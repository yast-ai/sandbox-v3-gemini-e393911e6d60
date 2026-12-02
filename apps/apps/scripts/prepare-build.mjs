import './locales.mjs';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { resolve } from 'node:path';

function run(cmd, args, env = process.env) {
  const res = spawnSync(cmd, args, { stdio: 'inherit', env });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`${cmd} ${args.join(' ')} exited ${res.status}`);
}

// On CI runners using the fast web-only R2 kit, @exact/shader's WGSL GPU module requires wasm-bindgen + Rust wasm32.
if (process.env.GITHUB_ACTIONS === 'true' && process.platform === 'linux' && !Bun.which('wasm-bindgen')) {
  const exact = process.env.EXACT || resolve(import.meta.dir, '../.exact/checkout');
  const gameToml = Bun.TOML.parse(readFileSync(resolve(exact, 'game/Cargo.toml'), 'utf8'));
  const bindgen = gameToml.workspace.dependencies['wasm-bindgen'].replace(/^=/, '');
  const toolchainToml = Bun.TOML.parse(readFileSync(resolve(exact, 'rust-toolchain.toml'), 'utf8'));
  const pin = toolchainToml.toolchain.channel;
  const { WEB_TOOLCHAIN } = await import(resolve(exact, 'scripts/cargo-check.mjs'));

  const kitTools = process.env.EXACT_R2_KIT ? resolve(process.env.EXACT_R2_KIT, 'tools') : null;
  const cargoBin = resolve(homedir(), '.cargo/bin');
  mkdirSync(cargoBin, { recursive: true });
  if (kitTools) mkdirSync(kitTools, { recursive: true });

  const staging = mkdtempSync(resolve(tmpdir(), 'keel-wasm-bindgen-'));
  try {
    const url = `https://github.com/wasm-bindgen/wasm-bindgen/releases/download/${bindgen}/wasm-bindgen-${bindgen}-x86_64-unknown-linux-musl.tar.gz`;
    run('bash', ['-c', `curl -fsSL --retry 3 --connect-timeout 10 "${url}" | tar -xz -C "${staging}" --strip-components=1`]);
    const extracted = resolve(staging, 'wasm-bindgen');
    if (existsSync(extracted)) {
      const cargoDest = resolve(cargoBin, 'wasm-bindgen');
      copyFileSync(extracted, cargoDest);
      chmodSync(cargoDest, 0o755);
      if (kitTools) {
        const kitDest = resolve(kitTools, 'wasm-bindgen');
        copyFileSync(extracted, kitDest);
        chmodSync(kitDest, 0o755);
      }
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }

  const env = { ...process.env, PATH: `${cargoBin}:${process.env.PATH || ''}` };
  run('rustup', ['toolchain', 'install', pin, '--profile', 'minimal', '--target', 'wasm32-unknown-unknown'], env);
  run('rustup', ['toolchain', 'install', WEB_TOOLCHAIN, '--profile', 'minimal', '--component', 'rust-src', '--component', 'llvm-tools', '--target', 'wasm32-unknown-unknown'], env);
}
