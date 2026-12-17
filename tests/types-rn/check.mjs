// Runs the RgbLibRn type tests when @utexo/rgb-sdk-rn is installed. It is
// not a devDependency: npm would install react and react-native as its
// peers. Without it the check is skipped with a notice, as the runtime
// suite (tests/facade-rn-engine.test.mjs) is.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
try {
  require.resolve('@utexo/rgb-sdk-rn/package.json');
} catch {
  console.warn('SKIPPED tests/types-rn: @utexo/rgb-sdk-rn is not installed');
  process.exit(0);
}
execFileSync(
  process.execPath,
  [
    require.resolve('typescript/bin/tsc'),
    '-p',
    fileURLToPath(new URL('./tsconfig.json', import.meta.url)),
  ],
  { stdio: 'inherit' }
);
