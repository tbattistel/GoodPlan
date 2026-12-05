import { parseArgs } from 'node:util';
import pkg from '../../package.json' with { type: 'json' };
import { formatIssue, loadPlan } from '../plan/index.js';

/** Documented exit codes. */
export const EXIT = {
  OK: 0,
  /** The command ran but found problems (e.g. validation errors). */
  FAILED: 1,
  /** Bad arguments or unknown command. */
  USAGE: 2,
} as const;

export interface Io {
  out: (line: string) => void;
  err: (line: string) => void;
}

const defaultIo: Io = {
  out: (l) => process.stdout.write(l + '\n'),
  err: (l) => process.stderr.write(l + '\n'),
};

export const VERSION: string = pkg.version;

const HELP = `spectator ${VERSION}: Cursor-style planning for any coding agent

Usage:
  spectator <command> [options]

Commands:
  validate <plan-dir>   Check a plan folder (.plans/<slug>) and print any problems

Options:
  --json                Print machine-readable JSON
  -v, --version         Print the version
  -h, --help            Print this help

Exit codes: 0 ok, 1 problems found, 2 usage error`;

/** Run the CLI with the given arguments (without "node" and the script path). */
export async function main(argv: string[], io: Io = defaultIo): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        json: { type: 'boolean' },
        version: { type: 'boolean', short: 'v' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (e) {
    io.err(`spectator: ${(e as Error).message}`);
    io.err('Run "spectator --help" for usage.');
    return EXIT.USAGE;
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;

  if (values.version) {
    io.out(values.json ? JSON.stringify({ version: VERSION }) : VERSION);
    return EXIT.OK;
  }
  if (values.help || !command) {
    io.out(HELP);
    return command || values.help ? EXIT.OK : EXIT.USAGE;
  }

  switch (command) {
    case 'validate':
      return validate(rest, !!values.json, io);
    default:
      io.err(`spectator: unknown command "${command}". Run "spectator --help" for usage.`);
      return EXIT.USAGE;
  }
}

async function validate(args: string[], json: boolean, io: Io): Promise<number> {
  const [dir] = args;
  if (!dir || args.length > 1) {
    io.err('Usage: spectator validate <plan-dir>');
    return EXIT.USAGE;
  }
  const result = await loadPlan(dir);
  if (json) {
    io.out(JSON.stringify({ ok: result.ok, issues: result.issues }, null, 2));
  } else {
    for (const issue of result.issues) {
      (issue.severity === 'error' ? io.err : io.out)(formatIssue(issue));
    }
    const errors = result.issues.filter((i) => i.severity === 'error').length;
    const warnings = result.issues.length - errors;
    if (result.ok) {
      io.out(
        `✓ ${dir} is valid${warnings ? ` (${warnings} warning${warnings > 1 ? 's' : ''})` : ''}`,
      );
    } else {
      io.err(`✗ ${dir}: ${errors} error${errors > 1 ? 's' : ''}`);
    }
  }
  return result.ok ? EXIT.OK : EXIT.FAILED;
}
