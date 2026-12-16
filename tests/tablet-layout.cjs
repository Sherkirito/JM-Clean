const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const root = path.join(__dirname, '..');

function loadModule(file, injected) {
  const mods = Object.assign({}, injected);
  const exportsObj = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src', file + '.js'), 'utf8'), {
    __d(factory, id, deps) {
      factory({}, k => mods[k] || {}, null, null, {exports: exportsObj}, exportsObj, deps);
      mods[id] = exportsObj;
    }
  });
  return exportsObj;
}

// 1. Verify SwipeTabs (2187) & ForumScreen (1652) load cleanly in isolation.
const noopReact = {
  createElement: (...a) => a,
  forwardRef: fn => fn,
  useState: init => [typeof init === 'function' ? init() : init, () => {}],
  useRef: v => ({current: v}),
  useCallback: fn => fn,
  useImperativeHandle: () => {},
  useEffect: () => {}
};
const swipeMod = loadModule('swipe-tabs', {55: noopReact, 2: {StyleSheet: {create: x => x, hairlineWidth: 1}}, 729: {colors: {secondary: '#ff7a00'}}});
assert.equal(typeof swipeMod.default, 'function', 'SwipeTabs exports component');
const forumMod = loadModule('forum-screen', {55: noopReact, 2: {StyleSheet: {create: x => x, hairlineWidth: 1}}, 1653: {default: () => null}, 808: {default: () => null}, 651: {lang: x => x}, 729: {colors: {secondary: '#ff7a00'}}, 2187: swipeMod, 2171: {Manage: () => null}});
assert.equal(typeof forumMod.default, 'function', 'ForumScreen exports component');

// 1. window-metrics.js falls back cleanly without Dimensions and tracks live window updates.
const winFallback = loadModule('window-metrics', {2186: loadModule('layout', {2: {}, 55: {}})});
assert.equal(winFallback.default.window.width, 390);
assert.equal(winFallback.default.window.height, 844);

let curWin = {width: 390, height: 844};
const listeners = new Set();
const mockRN = {
  StyleSheet: {create: x => x},
  Dimensions: {
    get: k => (k === 'window' ? curWin : curWin),
    addEventListener: (_ev, fn) => {
      listeners.add(fn);
      return {remove: () => listeners.delete(fn)};
    },
    removeEventListener: (_ev, fn) => listeners.delete(fn)
  }
};
const layoutMod = loadModule('layout', {55: {}, 2: mockRN});
const winMetrics = loadModule('window-metrics', {2186: layoutMod});
assert.equal(winMetrics.default.window.width, 390);
curWin = {width: 1120, height: 787};
assert.equal(winMetrics.default.window.width, 1120);
assert.equal(winMetrics.default.window.height, 787);

// 2. layout.js breakpoints (390x844 phone portrait, 787x1120 tablet portrait, 1120x787 tablet landscape).
curWin = {width: 390, height: 844};
const phone = layoutMod.read();
assert.equal(phone.cols, 3);
assert.equal(phone.useRail, false);
assert.equal(phone.detailSplit, false);
assert.equal(phone.readerSideSheet, false);
assert.equal(phone.readerSideDrawer, false);
assert.equal(phone.isTablet, false);

const tabPortrait = layoutMod.compute(787, 1120);
assert.equal(tabPortrait.cols, 5);
assert.equal(tabPortrait.useRail, false);
assert.equal(tabPortrait.detailSplit, false);
assert.equal(tabPortrait.isTablet, true);
assert.equal(tabPortrait.isLandscape, false);

const tabLand = layoutMod.compute(1120, 787, 1044);
assert.equal(tabLand.useRail, true);
assert.equal(tabLand.railWidth, 76);
assert.equal(tabLand.detailSplit, true);
assert.equal(tabLand.readerSideSheet, true);
assert.equal(tabLand.readerSideDrawer, true);
assert.equal(tabLand.cols, 6);

// 3. vertical-list-style & favorite-list-style dynamic getters track live window.
curWin = {width: 390, height: 844};
const vStyle = loadModule('vertical-list-style', {2: mockRN, 2186: layoutMod});
const fStyle = loadModule('favorite-list-style', {2: mockRN, 2186: layoutMod});
const wPhone = vStyle.comicVerticalListStyle.listCardContainer.width;
curWin = {width: 1120, height: 787};
const wTablet = vStyle.comicVerticalListStyle.listCardContainer.width;
assert.notEqual(wPhone, wTablet);
assert.equal(fStyle.comicFavoriteListStyle.listCardContainer.width, wTablet);

// 4. Verify native_build.declare_picker manifest patching for landscape & configChanges.
const pyOut = execFileSync('python', ['-c', `
import zipfile, struct, sys
import native_build
with zipfile.ZipFile('inputs/android-shell-r7.zip') as z:
    m = native_build.declare_picker(z.read('build-inputs/AndroidManifest.axml'))
lt = '<'
_, hdr, sz, cnt, _, _, sp, _ = struct.unpack_from(lt + 'HH6I', m, 8)
offs = struct.unpack_from(lt + str(cnt) + 'I', m, 8 + hdr)
cont = m[8 + sp:8 + sz]
names = [cont[o + 2:o + 2 + struct.unpack_from(lt + 'H', cont, o)[0] * 2].decode('utf-16le') for o in offs]
rest = m[8 + sz:]
_, mh, ms = struct.unpack_from(lt + 'HHI', rest)
rids = struct.unpack_from(lt + str((ms - mh) // 4) + 'I', rest, mh)
pos, found = 0, {}
while pos < len(rest):
    tag, _, ln = struct.unpack_from(lt + 'HHI', rest, pos)
    if tag == 0x102:
        start, stride, count = struct.unpack_from(lt + '3H', rest, pos + 24)
        nm, ori, cfg = None, None, None
        for i in range(count):
            at = pos + 16 + start + stride * i
            _, key = struct.unpack_from(lt + 'II', rest, at)
            typ = rest[at + 15]
            val = struct.unpack_from(lt + 'I', rest, at + 16)[0]
            if names[key] == 'name' and typ == 3:
                nm = names[val]
            elif key < len(rids) and rids[key] == 0x0101001e:
                ori = val
            elif key < len(rids) and rids[key] == 0x0101001f:
                cfg = val
        if nm in ('com.jiaohua_browser.MainActivity', 'org.jmclean.backup.BackupActivity', 'org.jmclean.backup.OfflineVerification', 'org.jmclean.backup.UpdateActivity'):
            found[nm] = [ori, cfg]
    pos += ln
import json
print(json.dumps(found))
`], {cwd: root, encoding: 'utf8'});

const activities = JSON.parse(pyOut);
assert.deepEqual(activities['com.jiaohua_browser.MainActivity'], [0xffffffff, 0xfb0]);
assert.equal(activities['org.jmclean.backup.BackupActivity'][1], 0xfb0);
assert.equal(activities['org.jmclean.backup.OfflineVerification'][1], 0xfb0);
assert.equal(activities['org.jmclean.backup.UpdateActivity'][1], 0xfb0);

console.log('PASS tablet-layout metrics, dynamic card styles, and landscape manifest attrs');
