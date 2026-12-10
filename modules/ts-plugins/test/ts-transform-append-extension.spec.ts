import {expect, test} from 'vitest';
import {transpile, assertSourceEqual} from './test-transformer.js';
// @ts-expect-error Aliased import, remapped to valid path in esm-loader
import appendExtension from '@vis.gl/ts-plugins/ts-transform-append-extension';

const input1 = `\
export type { TypedArray } from "./types";
export { add } from "./math/add";
import vs from "../shaders/vs.glsl";
import { Shader } from "@luma.gl/core";
export { vs, Shader };`;

const input2 = `\
const throttle = await import("lodash.throttle");
const Matrix4 = import("./math/matrix4");
import("./shaders").then((modules) => { });`;

const input3 = `\
export declare const defaultProps: Required<import("./canvas-surface").CanvasProps>;
export declare const props: import("../..").LightingProps;
export declare const parent: typeof import("..");
export declare const sibling: import(".").Sibling;
export declare const device: import("@luma.gl/core").Device;
export declare function load(): Promise<typeof import("./shaders/vs.glsl")>;
export type { Index } from "..";`;

const testCases = [
  {
    title: 'add default extension to js imports',
    config: {after: true},
    input: input1,
    output: `\
export { add } from "./math/add.js";
import vs from "../shaders/vs.glsl";
import { Shader } from "@luma.gl/core";
export { vs, Shader };`
  },
  {
    title: 'add default extension to d.ts imports',
    config: {afterDeclarations: true},
    input: input1,
    output: `\
export type { TypedArray } from "./types.js";
export { add } from "./math/add.js";
import vs from "../shaders/vs.glsl";
import { Shader } from "@luma.gl/core";
export { vs, Shader };`
  },
  {
    title: 'add custom extension to js imports',
    config: {after: true, extensions: ['.mjs', '.glsl.mjs']},
    input: input1,
    output: `\
export { add } from "./math/add.mjs";
import vs from "../shaders/vs.glsl.mjs";
import { Shader } from "@luma.gl/core";
export { vs, Shader };`
  },
  {
    title: 'dynamic imports',
    config: {after: true},
    input: input2,
    output: `\
const throttle = await import("lodash.throttle");
const Matrix4 = import("./math/matrix4.js");
import("./shaders.js").then((modules) => { });`
  },
  {
    title: 'import types and directory imports in d.ts',
    config: {afterDeclarations: true},
    input: input3,
    output: `\
export declare const defaultProps: Required<import("./canvas-surface.js").CanvasProps>;
export declare const props: import("../../index.js").LightingProps;
export declare const parent: typeof import("../index.js");
export declare const sibling: import("./index.js").Sibling;
export declare const device: import("@luma.gl/core").Device;
export declare function load(): Promise<typeof import("./shaders/vs.glsl")>;
export type { Index } from "../index.js";`
  }
];

test('ts-transform-append-extension', () => {
  for (const testCase of testCases) {
    const result = transpile({
      source: testCase.input,
      transformer: appendExtension,
      config: testCase.config,
      outputType: testCase.config.afterDeclarations ? 'd.ts' : 'js'
    });

    expect(assertSourceEqual(result, testCase.output), testCase.title).toBe(true);
  }
});
