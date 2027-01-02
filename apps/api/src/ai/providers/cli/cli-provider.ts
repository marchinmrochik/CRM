import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { childEnvironment } from '../../child-environment';
import { AiError, InvalidAnswer } from '../../errors';
import type { AiProvider, AiRequest, AiUsage, ProviderStatus } from '../../provider';
import {
  findProgram,
  inEmptyFolder,
  runProgram,
  type Program,
  type RunResult,
  type Surroundings,
} from './program';
import { firstRequest } from './stand-in';

const quick = 20000;
/** A model name goes into the arguments, so it must not look like an option. */
const modelName = /^[\p{L}\p{N}][\p{L}\p{N}._:/@-]*$/u;
export interface Call {
  args: string[];
  /** Files that the program reads from its empty folder. */
  files?: Record<string, string>;
}

/**
 * A program that uses the owner's own subscription. The adapters differ in arguments and in how an
 * answer looks. Everything about safety is here: no shell, no private text in arguments, a short
 * list of environment variables, an empty folder and no tools for the model.
 */
export abstract class CliProvider implements AiProvider {
  private state: ProviderStatus = 'checking';
  private found: { program: Program; version: string } | null = null;
  private refreshing: Promise<void> | null = null;
  /** Installed versions and models whose requests were seen to offer no dangerous tools. */
  private readonly safe = new Set<string>();
  constructor(
    protected readonly surroundings: Surroundings = {
      env: process.env,
      platform: process.platform,
    },
  ) {}
  protected abstract readonly program: string;
  /** Variables beyond the common list that this program needs, by name. */
  protected abstract readonly variables: string[];
  protected abstract readonly fixedVariables: Record<string, string>;
  protected abstract readonly signInArgs: string[];
  protected abstract isSignedIn(result: RunResult): boolean;
  /** The user text goes through standard input. */
  protected abstract call(schema: string, model: string): Call;
  /** Directs the program to the stand-in on this computer. */
  protected abstract standIn(address: string): { args: string[]; env: Record<string, string> };
  /** Names of the tools in a request that could read files, run commands or browse. */
  protected abstract dangerousTools(request: Record<string, unknown>): string[];
  protected abstract answer(result: RunResult): unknown;
  /** Counters of the program. Never throws, because the answer matters more. */
  protected abstract usage(result: RunResult): AiUsage | undefined;

  status() {
    return this.state;
  }
  version() {
    return this.found?.version ?? null;
  }
  /** Finds the program again and checks its sign-in. Spends no request. */
  refresh() {
    this.refreshing ??= this.look()
      .then((state) => {
        this.state = state;
      })
      .catch(() => {
        this.state = 'unsupported';
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }
  async generate({ instructions, input, schema, model, signal, onUsage }: AiRequest) {
    if (model && !modelName.test(model)) throw new AiError('AI_NOT_CONFIGURED');
    if (!this.found) await this.refresh();
    const { found } = this;
    if (!found || this.state !== 'ready') throw new AiError('AI_NOT_CONFIGURED');
    if (!(await this.isSafe(found, model))) {
      this.state = 'unsafe';
      throw new AiError('AI_NOT_CONFIGURED');
    }
    const result = await this.run(found.program, this.call(JSON.stringify(schema), model), {
      input: `${instructions}\n\n<data>\n${input}\n</data>\n`,
      signal,
    }).catch((error: unknown) => {
      if (error instanceof InvalidAnswer) throw error;
      // The program was removed or replaced while the app was running.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.found = null;
        this.state = 'not_installed';
        throw new AiError('AI_NOT_CONFIGURED');
      }
      throw new AiError('AI_FAILED');
    });
    const usage = this.usage(result);
    if (usage) onUsage?.(usage);
    try {
      return this.answer(result);
    } catch (error) {
      if (error instanceof AiError && error.code === 'AI_NOT_CONFIGURED')
        this.state = 'not_signed_in';
      throw error;
    }
  }

  private async look(): Promise<ProviderStatus> {
    const program = await findProgram(this.program, this.surroundings);
    if (!program) {
      this.found = null;
      return 'not_installed';
    }
    const signal = AbortSignal.timeout(quick);
    const { stdout } = await this.run(program, { args: ['--version'] }, { signal });
    const version = stdout.match(/\d+\.\d+\.\d+[\w.-]*/)?.[0];
    if (!version) return 'unsupported';
    this.found = { program, version };
    const signIn = await this.run(program, { args: this.signInArgs }, { signal });
    if (!this.isSignedIn(signIn)) return 'not_signed_in';
    return (await this.isSafe(this.found, '')) ? 'ready' : this.unsafeState;
  }
  private unsafeState: 'unsafe' | 'unsupported' = 'unsafe';
  /**
   * The text of a vacancy may contain instructions, so the model must have no tool that reads files
   * or runs commands. New versions add tools, so each one shows its first request to a stand-in.
   */
  private async isSafe({ program, version }: NonNullable<typeof this.found>, model: string) {
    const key = `${version} ${model}`;
    if (this.safe.has(key)) return true;
    const request = await firstRequest((address, signal) => {
      const { args, env } = this.standIn(address);
      const call = this.call(
        '{"type":"object","properties":{},"additionalProperties":false}',
        model,
      );
      return this.run(
        program,
        { ...call, args: [...call.args, ...args] },
        // The stand-in is on this computer, so a proxy must not be asked for it.
        { input: 'Check', signal, env: { ...env, NO_PROXY: '127.0.0.1' } },
      );
    });
    // No request at all: the arguments are not accepted by this version.
    this.unsafeState = request ? 'unsafe' : 'unsupported';
    if (!request || this.dangerousTools(request).length) return false;
    this.safe.add(key);
    return true;
  }
  private run(
    program: Program,
    { args, files = {} }: Call,
    { input, signal, env }: { input?: string; signal: AbortSignal; env?: Record<string, string> },
  ) {
    return inEmptyFolder(async (cwd) => {
      for (const [name, text] of Object.entries(files)) await writeFile(join(cwd, name), text);
      return runProgram({
        program,
        args,
        input,
        cwd,
        signal,
        outputChars: 600000,
        env: { ...this.environment(), ...env },
      });
    });
  }
  private environment() {
    const wanted = Object.entries(this.surroundings.env).filter(([name]) =>
      this.variables.includes(name.toUpperCase()),
    );
    return {
      ...childEnvironment(this.surroundings.env),
      ...Object.fromEntries(wanted),
      ...this.fixedVariables,
    };
  }
}
/** Chooses the failure by words of the program. The words themselves go nowhere. */
export function failureOf(message: string, status?: number | null): AiError {
  const has = (pattern: RegExp) => pattern.test(message);
  if (
    status === 401 ||
    status === 403 ||
    has(/not logged in|log ?in again|unauthori[sz]ed|\b40[13]\b|sign in|authenticat|refresh token/i)
  )
    return new AiError('AI_NOT_CONFIGURED');
  if (
    status === 429 ||
    has(
      /(?:usage|rate|session|weekly|5-hour) limit|limit reached|hit your .{0,30}limit|quota|\b429\b/i,
    )
  )
    return new AiError('AI_LIMIT');
  if (
    (status && status >= 500) ||
    has(
      /high demand|overloaded|\b5\d\d\b|ECONN|ENOTFOUND|EAI_AGAIN|connect|network|timed out|unavailable/i,
    )
  )
    return new AiError('AI_UNAVAILABLE');
  return new AiError('AI_FAILED');
}
