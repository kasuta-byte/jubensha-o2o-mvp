import { defineConfig, type Plugin } from "vite";
import { relative, resolve } from "node:path";
import { NodeTypes } from "@vue/compiler-core";
import type { CompilerOptions } from "vue/compiler-sfc";
import uni from "@dcloudio/vite-plugin-uni";

// Bind the shared preference only on a Vue page's root shell. The compiler
// merges this with other class bindings and preserves the component tree.
const bindDisplayClass: NonNullable<CompilerOptions["nodeTransforms"]>[number] = (node, context) => {
  if (node.type !== NodeTypes.ROOT || !/[\\/]src[\\/]pages[\\/].+\.vue$/.test(context.filename)) return;
  for (const root of node.children) {
    if (root.type !== NodeTypes.ELEMENT || root.tag !== "view") continue;
    const shell = root.props.find(prop => prop.type === NodeTypes.ATTRIBUTE &&
      prop.name === "class" && prop.value?.content.split(/\s+/).includes("page-shell"));
    if (!shell) continue;
    root.props.push({
      type: NodeTypes.DIRECTIVE, name: "bind", modifiers: [], loc: shell.loc,
      arg: {
        type: NodeTypes.SIMPLE_EXPRESSION, content: "class", loc: shell.loc,
        isStatic: true, constType: 3 // CAN_STRINGIFY
      },
      exp: {
        type: NodeTypes.SIMPLE_EXPRESSION, content: "$displayClass", loc: shell.loc,
        isStatic: false, constType: 0 // NOT_CONSTANT
      }
    });
  }
};

function preserveNativePageExports(): Plugin {
  let nativeBuild = false;
  let inputDir = "";
  return {
    name: "preserve-native-page-exports",
    apply: "build",
    configResolved(config) {
      nativeBuild = config.plugins.some((plugin) => plugin.name === "uni:app-nvue");
      inputDir = process.env.UNI_INPUT_DIR || resolve(config.root, "src");
    },
    moduleParsed(info) {
      if (!nativeBuild) return;
      // uni loads pages with import(...).then(() => {}), then esbuild imports their
      // default exports separately. Preserve that later bootstrap entry explicitly.
      for (const id of info.dynamicallyImportedIds) {
        if (!id.endsWith(".nvue")) continue;
        const fileName = relative(inputDir, id).replace(/\\/g, "/").replace(/\.nvue$/, ".js");
        this.emitFile({ type: "chunk", id, fileName, preserveSignature: "strict" });
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    uni({ vueOptions: { template: { compilerOptions: { nodeTransforms: [bindDisplayClass] } } } }),
    preserveNativePageExports()
  ],
  css: {
    postcss: {
      plugins: [{
        postcssPlugin: "scale-page-text",
        Once(root) {
          const file = root.source?.input.file?.replace(/\\/g, "/") || "";
          if (file.includes("/node_modules/") || !/\/src\/.+\.vue(?:\?|$)/.test(file)) return;
          // Scale typography before uni converts rpx. Leave geometry untouched.
          root.walkDecls("font-size", decl => {
            if (/^\d+(?:\.\d+)?rpx$/.test(decl.value)) {
              decl.value = `calc(${decl.value} * var(--display-scale, 1))`;
            }
          });
        }
      }]
    }
  }
});
