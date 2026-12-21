#!/usr/bin/env node
// Run every scenario in examples/scenarios and print a one-line outcome for each.
// Exit code 1 if any scenario's expect block does not match.
import { loadScenarios, runScenario, checkExpectations } from '../src/scenarios.js';

const verbose = process.argv.includes('--verbose');
let failed = 0;
for (const s of loadScenarios()) {
  const { outcome } = await runScenario(s);
  const mismatches = checkExpectations(outcome, s.expect);
  const mark = mismatches.length ? 'FAIL' : 'ok  ';
  if (mismatches.length) failed += 1;
  console.log(`${mark} ${s.id.padEnd(40)} ${s.title}`);
  for (const m of mismatches) console.log(`       ${m.path}: want ${JSON.stringify(m.want)} got ${JSON.stringify(m.got)}`);
  if (verbose) console.log(JSON.stringify(outcome, null, 2));
}
console.log(failed ? `\n${failed} scenario(s) did not match.` : '\nAll scenarios matched.');
process.exit(failed ? 1 : 0);
