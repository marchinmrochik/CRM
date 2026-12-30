export interface RouteStep {
  provider: string;
  model: string;
}
export interface Route extends RouteStep {
  fallback: RouteStep | null;
}
export interface Routing {
  fallbackRule: 'ask' | 'automatic';
  /** Null until the owner chooses: the configuration file decides then. */
  all: Route | null;
  tasks: Record<string, Route>;
}
export interface ProviderInfo {
  id: string;
  name: string;
  /** Null while background work is stopped. */
  status: string | null;
  version: string | null;
  check: { id: string; status: string; message: string | null; finishedAt: string } | null;
}
export interface AiOverview {
  worker: boolean;
  defaultProvider: { id: string; name: string } | null;
  tasks: string[];
  providers: ProviderInfo[];
}
export const statusNames: Record<string, string> = {
  ready: 'Ready',
  needs_model: 'Choose a model',
  not_configured: 'No key',
  checking: 'Checking',
  not_installed: 'Not installed',
  not_signed_in: 'Not signed in',
  unsupported: 'Version does not fit',
  unsafe: 'Not safe to use',
};
interface Step {
  text: string;
  /** Typed by the owner in a terminal, so it is shown as it is. */
  command?: string;
}
const programs: Record<string, { install: string; signIn: string; update: string }> = {
  'claude-cli': {
    install: 'irm https://claude.ai/install.ps1 | iex',
    signIn: 'claude auth login',
    update: 'claude update',
  },
  'codex-cli': {
    install: 'npm install -g @openai/codex',
    signIn: 'codex login',
    update: 'npm install -g @openai/codex@latest',
  },
};
/** What the owner does next, or nothing when the provider works. */
export function nextStep({ id, status }: ProviderInfo): Step | null {
  const program = programs[id];
  if (program)
    switch (status) {
      case 'not_installed':
        return {
          text: 'Open PowerShell, run this command and then press Check connection:',
          command: program.install,
        };
      case 'not_signed_in':
        return {
          text: 'Open PowerShell, run this command, sign in in the browser and then press Check connection:',
          command: program.signIn,
        };
      case 'unsupported':
        return {
          text: 'The installed version does not work with this app. Update it and then press Check connection:',
          command: program.update,
        };
      case 'unsafe':
        return {
          text: 'The installed version gives AI tools that can read files on this computer, and they cannot be turned off. It is not used. Update it or choose another provider:',
          command: program.update,
        };
    }
  if (status === 'not_configured')
    return {
      text: 'Write the key into the file .env in the folder of the app as OPENAI_API_KEY and restart the app. Keys are never entered or shown here.',
    };
  if (status === 'needs_model')
    return { text: 'Write the name of a model next to this provider below.' };
  return null;
}
/** To whom the text of a request goes. */
export const destinations: Record<string, string> = {
  'claude-cli': 'Uses your Claude subscription and its limits. Requests go to Anthropic.',
  'codex-cli': 'Uses your ChatGPT subscription and its limits. Requests go to OpenAI.',
  'openai-api': 'Uses an API key; every request is paid. Requests go to OpenAI.',
};
