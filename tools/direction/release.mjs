#!/usr/bin/env node
// node tools/direction/release.mjs seal [--stop STOP]
// node tools/direction/release.mjs copy|join|batch TARGET
// Run at the clean game root. Exit 1 for a failed test or finding, 2 for missing
// or untrusted evidence. A seal prepares evidence collection and moves nothing.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
    cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
    realpathSync, renameSync, writeFileSync
} from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scopeFor } from './stops.mjs';
import { audit, manifest, proofDir, releaseRecords, siteFolders, text } from './used.mjs';

function requireProof(ok, reason) {
    if (!ok) throw new Error(reason);
}

const json = data => JSON.stringify(data, null, 2) + '\n';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const inside = (child, dir) => child === dir || child.startsWith(dir + sep);

function sourceCommit() {
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
    requireProof(!git('status', '--porcelain'), 'source has uncommitted changes');
    return git('rev-parse', 'HEAD');
}

// A stop, when named, is one the approved plan defines. The seal keeps it, so evidence and approval can't change it.
function sealSite(dir, commit, describeSite, stop) {
    if (stop !== undefined) scopeFor(stop, message => requireProof(false, message));
    const site = describeSite('dist');
    requireProof(site.files.some(file => file.path === 'index.html' && file.size), 'dist has no built index.html');
    mkdirSync(dir, { recursive: true });
    requireProof(realpathSync(dir) === dir, 'use the real path of the proof folder');
    // Preserve pre-existing sites so an unchanged older target needs no
    // receipt for this seal. Never adopt a hand copy of the sealed bytes.
    const initial = {};
    for (const folder of siteFolders(dir, message => { throw new Error(message); })) {
        const { fingerprint } = describeSite(folder);
        if (fingerprint !== site.fingerprint) initial[folder] = fingerprint;
    }
    const records = releaseRecords(dir);
    mkdirSync(records);
    writeFileSync(join(records, 'initial.json'), json(initial), { flag: 'wx' });
    const seal = { version: 1, sourceCommit: commit, sealedAt: new Date().toISOString(), ...stop !== undefined && { stop }, site };
    writeFileSync(join(dir, 'seal.json'), json(seal), { flag: 'wx' });
    console.log(`release: sealed ${commit} ${site.fingerprint}` + (stop === undefined ? '' : ` for ${stop}`));
}

// Consume the unedited rh-gate --json report. --quick and --only cannot supply it.
function checkGate(report, seal, failed) {
    const steps = read('gate.json').steps;
    requireProof(report.quick === false && report.only === null && report.cwd === process.cwd()
        && report.config === resolve('gate.json') && Date.parse(report.at) >= Date.parse(seal.sealedAt)
        && Date.parse(report.at) <= Date.now(), 'missing, partial or stale full gate');
    requireProof(steps.some(step => step.name === 'used' && step.run.some(cmd =>
        Array.isArray(cmd) && cmd[0] === 'node' && cmd[1] === 'tools/direction/used.mjs'))
        && steps.some(step => step.name === 'build')
        && Array.isArray(report.results) && report.results.length === steps.length, 'partial gate results');
    for (const [index, step] of steps.entries()) {
        const result = report.results[index];
        requireProof(result?.name === step.name && Number.isFinite(result.seconds) && result.seconds >= 0,
            `missing gate step ${step.name} or time`);
        if (result.status === 'FAILED') {
            failed.push(`gate step ${step.name} failed`);
            return;
        }
        requireProof(result.status === 'passed', `gate step ${step.name} skipped or incomplete`);
    }
    requireProof(report.verdict === 'gate: green', 'gate did not report green');
}

// A release named Stop 2 lists open noticeable rough spots instead of blocking on them.
function checkFindings(findings, failed, scope, listed) {
    requireProof(Array.isArray(findings), 'missing findings list');
    for (const finding of findings) {
        const severity = text(finding?.severity) && finding.severity.trim().toLowerCase().replace('-', ' ');
        requireProof(['blocks play', 'confuses', 'must fix', 'noticeable rough spot'].includes(severity)
            && text(finding.id) && ['open', 'resolved'].includes(finding.status), 'unknown or incomplete finding');
        if (finding.status === 'open' && scope?.roughSpots && severity === 'noticeable rough spot') listed.push(finding);
        else if (finding.status === 'open') failed.push(`${finding.severity}: ${finding.id}`);
        else requireProof(text(finding.resolution), `missing resolution evidence for ${finding.id}`);
    }
}

function destination(arg, dir) {
    // Avoid aliasing the source, proof folder or a parent through a symlink.
    const target = resolve(arg);
    const parent = realpathSync(dirname(target));
    requireProof(parent !== target && join(parent, basename(target)) === target && !inside(process.cwd(), target)
        && !inside(target, process.cwd()) && !inside(dir, target) && !inside(target, dir)
        && !inside(releaseRecords(dir), target) && !inside(target, releaseRecords(dir)),
    'target must be separate from the game, proof and release records');
    const existing = lstatSync(target, { throwIfNoEntry: false });
    requireProof(!existing || (existing.isDirectory() && realpathSync(target) === target), 'target must be a plain folder');
    return target;
}

// Stage beside TARGET. Keep the old folder and roll back if publishing the
// receipt or ledger fails. The receipt is private, outside the measured bytes.
function publish(dir, receipt, site, { compareSite, sha256 }) {
    const { id, target, move, fingerprint, sourceCommit } = receipt;
    const history = join(dir, 'moves.json');
    const stage = mkdtempSync(join(dirname(target), '.wildsky-'));
    const next = join(stage, 'next');
    const old = join(stage, 'previous');
    cpSync('dist', next, { recursive: true, errorOnExist: true, force: false });
    requireProof(compareSite(site, next).ok, 'staged site changed after seal');

    const records = join(dir, 'receipts');
    mkdirSync(records, { recursive: true });
    const previous = existsSync(target);
    if (previous) receipt.previous = old;
    const body = json(receipt);
    const entry = { id, target, move, fingerprint, sourceCommit, receiptSha256: sha256(body) };
    // Only one writer can claim this proof folder. If interrupted, leave the
    // pending file for recovery and stop further moves until it is reconciled.
    const pending = join(dir, 'moves.pending');
    const moves = read(history);
    writeFileSync(pending, json([...moves, entry]), { flag: 'wx' });
    requireProof(json(read(history)) === json(moves), 'move history changed during release');
    if (previous) renameSync(target, old);
    let installed = false;
    try {
        renameSync(next, target);
        installed = true;
        writeFileSync(join(records, id + '.json'), body, { flag: 'wx' });
        writeFileSync(join(releaseRecords(dir), id + '.sha256'), entry.receiptSha256, { flag: 'wx' });
        renameSync(pending, history);
    } catch (error) {
        if (installed) renameSync(target, next);
        if (previous) renameSync(old, target);
        throw error;
    }
    console.log(`release: ${move} ${target} at ${fingerprint}, receipt ${join(records, id + '.json')}`);
    if (previous) console.log(`release: previous copy kept at ${old}`);
}

export async function release(args, getSource = sourceCommit) {
    try {
        const [move, arg] = args;
        const dir = proofDir();
        const tools = await manifest();
        const commit = getSource();
        requireProof(/^[a-f0-9]{40}$/.test(commit), 'missing source commit');
        requireProof(lstatSync('dist').isDirectory(), 'dist must be a plain folder');
        requireProof(!inside(dir, resolve('dist')) && !inside(resolve('dist'), dir), 'proof must be outside dist');
        if (existsSync(dir)) requireProof(realpathSync(dir) === dir, 'use the real path of the proof folder');
        if (move === 'seal' && (args.length === 1 || (args.length === 3 && arg === '--stop'))) {
            sealSite(dir, commit, tools.describeSite, args[2]);
            return 0;
        }
        requireProof(['join', 'batch', 'copy'].includes(move) && args.length === 2 && text(arg),
            'usage: release.mjs seal [--stop STOP] | join|batch|copy TARGET');
        const target = destination(arg, dir);
        const digest = name => tools.sha256(readFileSync(join(dir, name)));
        const evidenceSha256 = digest('evidence.json');
        const gateSha256 = digest('gate.json');
        const { problems, failed, seal, evidence, scope, deferred, standIns, waived } = await audit(dir);
        requireProof(!problems.length, problems.join('\n'));
        requireProof(seal.sourceCommit === commit, 'stale source commit');
        const fingerprint = seal.site.fingerprint;
        const gate = read(join(dir, 'gate.json'));
        checkGate(gate, seal, failed);
        const roughSpots = [];
        checkFindings(evidence.findings, failed, scope, roughSpots);
        if (failed.length) {
            for (const reason of failed) console.error(`release: ${reason}`);
            return 1;
        }

        const approval = read(join(dir, 'approval.json'));
        // A scene go from the director is separate from permission to move bytes.
        requireProof(approval?.version === 1 && approval.decision === 'approve move'
            && text(approval.decisionId) && text(approval.approvedBy) && text(approval.source)
            && Date.parse(approval.approvedAt) >= Date.parse(gate.at) && Date.parse(approval.approvedAt) <= Date.now()
            && approval.move === move && approval.target === target && approval.sourceCommit === commit
            && approval.fingerprint === fingerprint && approval.stop === seal.stop, 'unapproved move or unknown approval version');
        requireProof(approval.evidenceSha256 === evidenceSha256 && approval.gateSha256 === gateSha256
            && digest('evidence.json') === evidenceSha256 && digest('gate.json') === gateSha256,
        'evidence or gate changed since approval');
        // A release named for a stop records it with what it let through: the beats the plan defers past it, and
        // at Stop 2 the stand-in takes and open rough spots.
        const receipt = {
            version: 1, tool: 'release.mjs', id: randomUUID(), move, target, sourceCommit: commit, fingerprint,
            sealedAt: seal.sealedAt, ...scope && { stop: scope.stop, deferred, standIns, roughSpots },
            releasedAt: new Date().toISOString(), standardsVersion: evidence.standardsVersion,
            checks: evidence.checks, findings: evidence.findings, gate: gate.results, approval,
            waivers: waived
        };
        publish(dir, receipt, seal.site, tools);
        for (const line of waived) console.log(`release: ${line}`);
        for (const finding of roughSpots) console.log(`release: listed, not blocking at ${scope.stop}: ${finding.severity}: ${finding.id}`);
        return 0;
    } catch (error) {
        console.error(`release: ${error.message}`);
        return 2;
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exitCode = await release(process.argv.slice(2));
}
