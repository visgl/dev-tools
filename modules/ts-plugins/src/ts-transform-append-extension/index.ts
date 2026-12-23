/**
 * TypeScript transform to append file extension to import statements in the compiled JS files
 * and to imports, including inline `import("./module")` types, in declaration files.
 * An import of a directory is resolved to its index file: `'..'` => `'../index.js'`.
 * Usage with ts-patch:
   {
      "plugins": [
        {
          "transform": "ocular-dev-tools/ts-transform-append-extension",
          "extensions": [".js"],
          "after": true
        }
      ]
   }
 * Adapted from https://github.com/murolem/ts-transformer-append-js-extension to support custom extensions
 */
import * as path from 'path';
import type {Program, TransformationContext, SourceFile, Node} from 'typescript';
import type {TransformerExtras, PluginConfig} from 'ts-patch';

type AppendExtensionPluginConfig = PluginConfig & {
  /** List of file extensions, for example:
   * '.js': applies to paths without an extension, e.g. `import {add} from './math'` => `import {add} from './math.js'`
   * '.lib.cjs': applies to paths ending with .lib, e.g. `import fft from './fft.lib` => `import fft from './fft.lib.cjs'`
   * @default [".js"]
   */
  extensions?: string[];
};

export default function (
  program: Program,
  pluginConfig: AppendExtensionPluginConfig,
  {ts}: TransformerExtras
) {
  // only append .js when module specifier has no extension or user-provided extensions
  const {extensions = ['.js']} = pluginConfig;
  const extMappings = new Map<string, string>();
  for (const ext of extensions) {
    const addition = path.extname(ext) || ext;
    const base = path.basename(ext, addition);
    extMappings.set(base, addition);
  }

  /** Source file extensions that a module specifier without an extension can resolve to */
  const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.d.ts', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];

  /** Returns true if a relative module specifier resolves to a directory rather than a file */
  function isDirectoryImport(specifier: string, sourceFileName: string): boolean {
    // `.`, `..`, `../..` and specifiers with a trailing slash can only be directories
    if (/(^|\/)\.\.?$/.test(specifier) || specifier.endsWith('/')) return true;
    const resolved = path.resolve(path.dirname(sourceFileName), specifier);
    if (SOURCE_EXTENSIONS.some((ext) => ts.sys.fileExists(resolved + ext))) return false;
    return ts.sys.directoryExists(resolved);
  }

  function shouldMutateImportSource(
    node: Node | undefined,
    sourceFile: SourceFile
  ): string | false {
    if (!node || !ts.isStringLiteral(node)) return false;
    const specifier = node.text;
    // only when path is relative
    const isRelative =
      specifier === '.' ||
      specifier === '..' ||
      specifier.startsWith('./') ||
      specifier.startsWith('../');
    if (!isRelative) return false;
    // a directory import needs its index file spelled out
    if (extMappings.has('') && isDirectoryImport(specifier, sourceFile.fileName)) {
      return `${specifier.replace(/\/$/, '')}/index${extMappings.get('')}`;
    }
    // only when module specifier has accepted extension
    const ext = path.extname(specifier);
    if (!extMappings.has(ext)) return false;
    return specifier + extMappings.get(ext);
  }

  return (ctx: TransformationContext) => {
    const {factory} = ctx;

    return (sourceFile: SourceFile) => {
      function visit(node: Node): Node {
        if (ts.isImportDeclaration(node)) {
          const newImportSource = shouldMutateImportSource(node.moduleSpecifier, sourceFile);
          if (newImportSource) {
            const newModuleSpecifier = factory.createStringLiteral(newImportSource);
            node = factory.updateImportDeclaration(
              node,
              node.modifiers,
              node.importClause,
              newModuleSpecifier,
              node.assertClause
            );
          }
        } else if (ts.isExportDeclaration(node)) {
          const newImportSource = shouldMutateImportSource(node.moduleSpecifier, sourceFile);
          if (newImportSource) {
            const newModuleSpecifier = factory.createStringLiteral(newImportSource);
            node = factory.updateExportDeclaration(
              node,
              node.modifiers,
              node.isTypeOnly,
              node.exportClause,
              newModuleSpecifier,
              node.assertClause
            );
          }
        } else if (
          ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword
        ) {
          const newImportSource = shouldMutateImportSource(node.arguments[0], sourceFile);
          if (newImportSource) {
            const newArgs = node.arguments.slice();
            newArgs[0] = factory.createStringLiteral(newImportSource);
            node = factory.updateCallExpression(node, node.expression, node.typeArguments, newArgs);
          }
        } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
          // Inline `import("./module").Type`, which the compiler writes into declarations
          // for inferred types
          const newImportSource = shouldMutateImportSource(node.argument.literal, sourceFile);
          if (newImportSource) {
            node = factory.updateImportTypeNode(
              node,
              factory.createLiteralTypeNode(factory.createStringLiteral(newImportSource)),
              node.attributes,
              node.qualifier,
              node.typeArguments,
              node.isTypeOf
            );
          }
        }

        return ts.visitEachChild(node, visit, ctx);
      }

      return ts.visitNode(sourceFile, visit);
    };
  };
}
