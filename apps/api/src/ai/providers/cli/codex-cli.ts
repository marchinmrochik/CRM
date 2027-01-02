import { InvalidAnswer } from '../../errors';
import { usageOf } from '../../provider';
import { CliProvider, failureOf } from './cli-provider';
import type { RunResult } from './program';

/** Features that give the model tools. A version that does not know one of them is refused. */
const disabled = [
  'shell_tool',
  'unified_exec',
  'code_mode_host',
  'view_image',
  'image_generation',
  'apps',
  'plugins',
  'remote_plugin',
  'multi_agent',
  'goals',
  'sleep_tool',
  'tool_suggest',
  'browser_use',
  'browser_use_external',
  'computer_use',
  'in_app_browser',
  'hooks',
  'workspace_dependencies',
];
/**
 * What may stay: messages to the owner, waiting, the clock, and names that have nothing to work
 * with, because no MCP server is configured, the sandbox refuses changes and the program that would
 * run scripts is off.
 */
const harmless = new Set([
  'functions/exec',
  'functions/wait',
  'functions/request_user_input_async',
  'functions/send_message_to_user_async',
  'message_user/request_user_input',
  'message_user',
  'nested/apply_patch',
  'nested/clock__curr_time',
  'nested/list_mcp_resource_templates',
  'nested/list_mcp_resources',
  'nested/read_mcp_resource',
]);
interface Tool {
  type?: string;
  name?: string;
  description?: string;
  tools?: Tool[];
}
interface Item {
  type?: string;
  tools?: Tool[];
  content?: { text?: string }[] | string;
}
interface Event {
  type?: string;
  message?: string;
  error?: { message?: string };
  item?: { type?: string; text?: string };
  usage?: Record<string, unknown>;
}
/** Codex with the owner's ChatGPT subscription. */
export class CodexCliProvider extends CliProvider {
  protected readonly program = 'codex';
  protected readonly variables = ['CODEX_HOME'];
  protected readonly fixedVariables = {};
  protected readonly signInArgs = ['login', 'status'];
  protected isSignedIn({ code }: RunResult) {
    return code === 0;
  }
  protected call(schema: string, model: string) {
    return {
      files: { 'schema.json': schema },
      args: [
        'exec',
        '--sandbox',
        'read-only',
        '--skip-git-repo-check',
        '--ephemeral',
        '--ignore-user-config',
        '--ignore-rules',
        '--web-search',
        'disabled',
        '--no-subagents',
        ...disabled.flatMap((feature) => ['--disable', feature]),
        '-c',
        'approval_policy="never"',
        '--output-schema',
        'schema.json',
        '--json',
        ...(model ? [`--model=${model}`] : []),
        '-',
      ],
    };
  }
  protected standIn(address: string) {
    return {
      args: ['-c', `openai_base_url="${address}/v1"`],
      env: { CODEX_API_KEY: 'stand-in' },
    };
  }
  protected dangerousTools({ tools, input }: Record<string, unknown>) {
    const items = (Array.isArray(input) ? input : []) as Item[];
    const names = [
      ...toolNames((tools ?? []) as Tool[]),
      ...items.flatMap((item) => (item.type === 'additional_tools' ? toolNames(item.tools) : [])),
      // Tools that are described to the model as text and loaded when it asks for them.
      ...items.flatMap(({ content }) =>
        (Array.isArray(content) ? content : []).flatMap(({ text = '' }) =>
          [...text.matchAll(/<tools>([\s\S]*?)<\/tools>/g)].flatMap(([, list]) =>
            [...list.matchAll(/^- ([\w./-]+):/gm)].map(([, name]) => name),
          ),
        ),
      ),
    ];
    return names.filter((name) => !harmless.has(name));
  }
  protected usage({ stdout }: RunResult) {
    const { usage = {} } = eventsIn(stdout).findLast((event) => event.usage) ?? {};
    // The remembered part is already inside the input here.
    return usageOf([usage.input_tokens], usage.output_tokens);
  }
  protected answer({ code, stdout, stderr }: RunResult) {
    const events = eventsIn(stdout);
    const failed = events.findLast((event) => event.type === 'turn.failed');
    if (failed) throw failureOf(failed.error?.message ?? '');
    if (code !== 0 || !events.some((event) => event.type === 'turn.completed'))
      throw failureOf(stderr.match(/^error: .*$/im)?.[0] ?? '');
    const text = events.findLast((event) => event.item?.type === 'agent_message')?.item?.text;
    if (!text) throw new InvalidAnswer('The structured answer is missing.');
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new InvalidAnswer('The answer was not valid JSON.');
    }
  }
}
const eventsIn = (stdout: string) =>
  stdout.split('\n').flatMap((line): Event[] => {
    try {
      const event = JSON.parse(line) as Event | null;
      return event && typeof event === 'object' ? [event] : [];
    } catch {
      return [];
    }
  });
/** Full names, and the ones that a tool for scripts lists as headings of its description. */
function toolNames(tools: Tool[] = [], group = ''): string[] {
  return tools.flatMap(({ tools: nested, name, type, description = '' }) =>
    nested
      ? toolNames(nested, `${group}${name}/`)
      : [
          `${group}${name ?? type}`,
          ...[...description.matchAll(/^### `([^`]+)`/gm)].map(([, inner]) => `nested/${inner}`),
        ],
  );
}
