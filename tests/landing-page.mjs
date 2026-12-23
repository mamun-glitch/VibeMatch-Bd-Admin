// Render and exercise the production LandingView without depending on a browser.
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const temp = mkdtempSync(join(root, '.landing-test-'));
try {
  const out = join(temp, 'landing.mjs');
  await build({
    absWorkingDir: root, entryPoints: ['src/components/LandingView.tsx'],
    bundle: true, platform: 'node', format: 'esm', packages: 'external',
    loader: {'.css': 'empty'}, jsx: 'automatic', outfile: out,
  });
  const {LandingContent:LandingView} = await import(pathToFileURL(out).href);
  let clicks = 0;
  const tree = LandingView({stats: null, country: null, verified: false, onStartMatching: () => clicks++});
  const markup = renderToStaticMarkup(tree);
  function find(node, type) {
    if (Array.isArray(node)) return node.flatMap(n => find(n, type));
    if (!node || typeof node !== 'object') return [];
    return [...(node.type === type ? [node] : []), ...find(node.props?.children, type)];
  }
  const buttons = find(tree, 'button');
  assert.equal(buttons.length, 1);
  buttons[0].props.onClick();
  assert.equal(clicks, 1, 'Get Started calls existing matching entry handler');
  const loading=LandingView({stats:null,country:null,verified:false,sessionStatus:'loading',onStartMatching:()=>{}});
  assert.equal(find(loading,'button')[0].props.disabled,true);
  assert.match(renderToStaticMarkup(loading),/Checking access/);
  const approved=LandingView({stats:null,country:null,verified:true,sessionStatus:'ready',onStartMatching:()=>{}});
  assert.match(renderToStaticMarkup(approved),/Enter Chat/);
  const blocked=LandingView({stats:null,country:null,verified:true,entryBlocked:true,onStartMatching:()=>{}});
  assert.equal(find(blocked,'button')[0].props.disabled,true);
  const links = find(tree, 'a').map(x => x.props);
  assert.equal(links.length, 3);
  assert.deepEqual(links.map(x => x.href), [
    'https://www.instagram.com/teamvibex52/',
    'https://www.facebook.com/TeamVibeX52',
    'mailto:teamvibex52@gmail.com',
  ]);
  for (const a of links.slice(0,2)) {
    assert.equal(a.target, '_blank');
    assert.match(a.rel, /noopener/);
    assert.match(a.rel, /noreferrer/);
  }
  for (const label of ['Meet as strangers.', 'Stay as friends.', 'Get Started', '18+ only', 'Verification required', 'No account registration', 'For any enquiries, contact:', 'teamvibex52@gmail.com', 'Team VibeX 52', 'Text chat', 'Voice calls', 'Video calls']) assert.ok(markup.includes(label), label);
  assert.ok(!markup.includes('Developed By'));
  for (const image of find(tree, 'img')) {
    const bytes = readFileSync(join(root, 'public', image.props.src));
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  }
  const css = readFileSync(join(root, 'src/components/LandingView.css'), 'utf8');
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /@keyframes vm-float/);
  assert.match(css, /@keyframes vm-orbit-spin/);
  assert.match(css, /@keyframes vm-twinkle/);
  console.log('PASS: home content, both WebP logos, Get Started handler, exact Instagram/Facebook/email links, safe new-tab attributes, animation and reduced-motion CSS.');
} finally {
  rmSync(temp, {recursive: true, force: true});
}
