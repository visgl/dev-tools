// Registers an alias for this module
import {resolve} from 'path';
import fs from 'fs';
import {getValidPath} from '../utils/utils.js';
import type {PackageJson} from '../utils/types.js';

type ModuleInfo = {
  name: string;
  path: string;
  packageInfo: PackageJson;
};

export function getModuleInfo(path: string): ModuleInfo | null {
  if (fs.lstatSync(path).isDirectory()) {
    try {
      const packageInfoText = fs.readFileSync(resolve(path, 'package.json'), 'utf-8');
      const packageInfo = JSON.parse(packageInfoText) as PackageJson;
      return {
        name: packageInfo.name,
        path,
        packageInfo
      };
    } catch {
      // ignore if sub directory does not contain package.json
    }
  }
  return null;
}

// Get information of all submodules
function getSubmodules(packageRoot: string): {[name: string]: ModuleInfo} {
  const submodules: Record<string, ModuleInfo> = {};
  const parentPath = resolve(packageRoot, './modules');

  if (fs.existsSync(parentPath)) {
    // monorepo
    fs.readdirSync(parentPath).forEach((item) => {
      const itemPath = resolve(parentPath, item);
      const moduleInfo = getModuleInfo(itemPath);
      if (moduleInfo) {
        submodules[moduleInfo.name] = moduleInfo;
      }
    });
  } else {
    const moduleInfo = getModuleInfo(packageRoot);
    if (moduleInfo) {
      submodules[moduleInfo.name] = moduleInfo;
    }
  }

  return submodules;
}

/**
 * Returns aliases from each workspace module's name to its `src` folder, or to its built
 * `dist` folder in `dist` mode. Modules with no `dist` folder are left out in `dist` mode.
 * @param mode Whether to alias modules to their sources or their build output.
 * @param packageRoot Root of the repository, which may hold a `modules` folder.
 * @returns Aliases keyed by package name.
 */
export default function getAliases(
  mode: 'src' | 'dist',
  packageRoot: string = process.env.PWD!
): Record<string, string> {
  const aliases: Record<string, string> = {};
  const submodules = getSubmodules(packageRoot);

  for (const moduleName in submodules) {
    const {path} = submodules[moduleName];

    const testPath = resolve(path, 'test');
    if (fs.existsSync(testPath)) {
      aliases[`${moduleName}/test`] = testPath;
    }

    if (mode === 'dist') {
      const distPath = getValidPath(
        resolve(path, 'dist/es5'),
        resolve(path, 'dist/esm'),
        resolve(path, 'dist')
      );
      // An unbuilt module gets no alias, so bundlers resolve it from node_modules
      // instead of failing on a null alias.
      if (distPath) {
        aliases[moduleName] = distPath;
      }
    } else {
      aliases[moduleName] = resolve(path, 'src');
    }
  }

  return aliases;
}
