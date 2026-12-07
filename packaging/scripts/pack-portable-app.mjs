import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [source, archive, executable, asarTools, fuseTools, mode] = process.argv.slice(2);
if (!fuseTools) throw new Error('Expected: source archive executable asarTools fuseTools');

function dependencyRoot(directory) {
  return createRequire(join(resolve(directory), 'package.json'));
}

const resolveAsar = dependencyRoot(asarTools);
const { createPackage, extractFile, listPackage } = await import(pathToFileURL(resolveAsar.resolve('@electron/asar')));
const { flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options } =
  dependencyRoot(fuseTools)('@electron/fuses');

if (mode !== '--verify') await createPackage(source, archive);
const locked = {
  RunAsNode: false,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  OnlyLoadAppFromAsar: true,
  GrantFileProtocolExtraPrivileges: false,
};
const fields = Object.fromEntries(Object.entries(locked).map(([name, enabled]) => [FuseV1Options[name], enabled]));
if (mode !== '--verify') await flipFuses(executable, { version: FuseVersion.V1, ...fields });
const wire = await getCurrentFuseWire(executable);
for (const [name, enabled] of Object.entries(locked)) {
  if (wire[FuseV1Options[name]] !== (enabled ? 49 : 48)) throw new Error('Unexpected Electron fuse: ' + name);
}
const files = listPackage(archive);
for (const entry of files) {
  const name = entry.replace(/^[/\\]+/, '');
  if (!extractFile(archive, name).equals(readFileSync(join(source, name)))) {
    throw new Error('Packaged ASAR entry differs from source: ' + name);
  }
}
process.stdout.write(JSON.stringify({ files, fuses: locked }));
