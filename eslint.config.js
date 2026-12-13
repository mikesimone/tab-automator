import js from '@eslint/js';
import pluginVue from 'eslint-plugin-vue';
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';
import prettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';

const production = process.env.NODE_ENV === 'production';

export default defineConfigWithVueTs(
	{
		ignores: ['dist/**', 'coverage/**', 'node_modules/**', 'scripts/**'],
	},
	{
		languageOptions: {
			ecmaVersion: 2022,
			sourceType: 'module',
			globals: {
				...globals.browser,
				...globals.webextensions,
			},
		},
	},
	js.configs.recommended,
	pluginVue.configs['flat/recommended'],
	vueTsConfigs.recommended,
	prettierRecommended,
	{
		rules: {
			'vue/no-unused-vars': 'error',
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
			'@typescript-eslint/explicit-module-boundary-types': 'off',
			'@typescript-eslint/explicit-function-return-type': 'off',
			'@typescript-eslint/no-explicit-any': 'off',
			'no-console': production ? 'warn' : 'off',
			'no-debugger': production ? 'warn' : 'off',
			'prettier/prettier': 'error',
		},
	},
	{
		files: ['**/*.vue'],
		rules: {
			'vue/multi-word-component-names': 'off',
		},
	}
);
