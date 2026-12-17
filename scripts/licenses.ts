import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface QueriedPackage {
  name: string;
  version?: string;
  location: string;
  path: string;
  license?: unknown;
  licenses?: unknown;
}

export interface DependencyLicense {
  name: string;
  version: string | null;
  licenses: string[];
  text: string | null;
}

const LICENSE_FILE_PATTERN = /^(?:licen[cs]e|copying|notice)(?:-\w+)?(?:\.(?:md|markdown|txt))?$/i;

// the license field is usually an SPDX expression, in old packages an object with a type
const licenseName = (value: unknown): string | null => {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string') {
    return value.type;
  }
  return null;
};

// old packages list their licenses in a licenses array instead of the license field
const licenseNames = ({ license, licenses }: QueriedPackage): string[] =>
  (license !== undefined ? [license] : Array.isArray(licenses) ? licenses : [])
    .map(licenseName)
    .filter((name): name is string => !!name);

const licenseText = (packagePath: string): string | null => {
  const texts = readdirSync(packagePath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENSE_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'))
    .map((name) => readFileSync(join(packagePath, name), 'utf8').replace(/\r\n?/g, '\n').trim())
    .filter((text) => text !== '');

  return texts.length > 0 ? texts.join('\n\n') : null;
};

export const collectDependencyLicenses = (packages: QueriedPackage[]): DependencyLicense[] =>
  packages
    // the root package is the formatter itself
    .filter((pkg) => pkg.location !== '')
    .map((pkg) => ({
      name: pkg.name,
      version: pkg.version ?? null,
      licenses: licenseNames(pkg),
      text: licenseText(pkg.path),
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, 'en') || (a.version ?? '').localeCompare(b.version ?? '', 'en', { numeric: true })
    );

if (import.meta.main) {
  const output = execFileSync('npm', ['query', '.prod'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  process.stdout.write(JSON.stringify(collectDependencyLicenses(JSON.parse(output))));
}
