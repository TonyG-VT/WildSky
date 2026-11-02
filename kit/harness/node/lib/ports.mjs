// The harness's port plan (kit/harness/DESIGN.md §2). Every port is also a flag, so a team's copy can use
// its sandbox's ports. Everything binds to loopback only.
export const PORTS = Object.freeze({
  proxy: 9440,          // guard proxy
  tabs: 9441,           // the tabs origin, https://127.0.0.1:9441
  buildFirst: 9442,     // 9442–9449: one build origin each, https://localhost:<port>
  buildLast: 9449,
  builderCheckFirst: 9450, // 9450–9457: team k gets 9450+2k (server) and 9451+2k (proxy)
  builderCheckLast: 9457,
  roostCoreTests: 9458, // request interception; nothing listens
  harnessTests: 9459,
  min: 9440,
  max: 9459,
});

export function checkPort(port, what = 'port') {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new RangeError(`${what} must be a whole number from 1 to 65535, not ${port}`);
  }
  return port;
}
