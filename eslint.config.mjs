import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const reactRecommended =
  react.configs?.flat?.recommended ?? {
    plugins: { react },
    rules: react.configs?.recommended?.rules ?? {},
  };

export default [
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/.turbo/**",
      "**/.next/**",
      "**/next-env.d.ts",
      "**/public/mockServiceWorker.js",
      ".pnpm/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactRecommended,
  reactHooks.configs.flat.recommended,
  reactRefresh.configs.vite(),
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.browser,
    },
    settings: {
      react: { version: "detect" },
    },
    rules: {
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",
    },
  },
  {
    // Next.js apps: App Router files legitimately co-export metadata /
    // generateMetadata / generateStaticParams alongside components, and Fast
    // Refresh is handled by Next itself — the Vite-oriented rule is noise.
    files: [
      "apps/docs/**/*.{ts,tsx}",
      "apps/web-next/**/*.{ts,tsx}",
      "apps/booking-service/**/*.{ts,tsx}",
      "apps/marketplace/**/*.{ts,tsx}",
      "apps/control-centre/**/*.{ts,tsx}",
    ],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  {
    // HeroUI wrappers are a COMPILED LIBRARY surface, not Vite-HMR app modules,
    // so React Fast Refresh does not apply to them. Compound wrappers
    // intentionally co-export a component built via `Object.assign(...)` (for the
    // `AppX.Slot` static-member API) and, for AppModal, a re-exported disclosure
    // hook — both of which the `react-refresh` heuristic cannot recognize. The
    // rule is irrelevant here, so it is scoped off for the wrapper directory.
    files: ["packages/ui/src/components/heroui/**/*.{ts,tsx}"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  {
    files: [
      "apps/docs/**/*.{ts,tsx}",
      "apps/web-react/**/*.{ts,tsx}",
      "apps/web-next/**/*.{ts,tsx}",
      "apps/booking-service/**/*.{ts,tsx}",
      "apps/marketplace/**/*.{ts,tsx}",
      "apps/control-centre/**/*.{ts,tsx}",
      "apps/lab/**/*.{ts,tsx}",
      "packages/ui/**/*.{ts,tsx}",
      "packages/auth/**/*.{ts,tsx}",
    ],
    languageOptions: {
      parserOptions: {
        project: [
          "apps/docs/tsconfig.json",
          "apps/web-react/tsconfig.app.json",
          "apps/web-react/tsconfig.node.json",
          "apps/web-next/tsconfig.json",
          "apps/booking-service/tsconfig.json",
          "apps/marketplace/tsconfig.json",
          "apps/control-centre/tsconfig.json",
          "apps/lab/tsconfig.app.json",
          "apps/lab/tsconfig.node.json",
          "packages/ui/tsconfig.json",
          "packages/auth/tsconfig.json",
        ],
        tsconfigRootDir: __dirname,
      },
    },
  },
  {
    files: ["**/*.{cjs,js,ts,mjs}"],
    ignores: ["apps/**/*"],
    languageOptions: {
      globals: globals.node,
    },
  },
];
