import type { SSHDebugResult, SSHDebugSummary, SSHDebugCheck } from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { Fragment } from "react";
import { copyChip, pill } from "../../../widgets";
import { plural } from "../../../words";

// What `devops network ssh debug --json` found, drawn for the Network overview's panel and for the SSH page alike. Its suggestions, some of
// them `sudo` commands, are offered to copy and never run from here.
const CHECK_PILLS = { ok: ["Passed", "good"], error: ["Problem", "bad"], unknown: ["Not confirmed", "warn"] } as const;
const GROUPS = [
  ["installation", "Installed"],
  ["service", "Switched on"],
  ["configuration", "Settings"],
  ["permissions", "Sign-in rights"],
  ["network", "Listening"],
  ["firewall", "Firewall"],
] as const;
const GROUP_MARKS = { ok: ["good", "check"], error: ["bad", "alert"], unknown: ["warn", "info"], none: ["", "info"] };

export const summaryText = (summary: SSHDebugSummary) =>
  summary.ready
    ? "ready for SSH connections"
    : [summary.error_count > 0 && plural(summary.error_count, "problem"), summary.unknown_count > 0 && `${summary.unknown_count} not confirmed`]
        .filter(Boolean)
        .join(" · ");

export const passedPills = (checks: SSHDebugCheck[]) =>
  checks
    .filter(check => check.status === "ok")
    .map(check => (
      <span key={check.identifier} className="pill good">
        {check.label}
      </span>
    ));

const checkRow = (check: SSHDebugCheck) => (
  <li key={check.identifier} className="session-row check-row">
    <div className="session-text">
      <strong>{check.label}</strong>
      <span>{check.message}</span>
      {check.manual_advice.map(advice => (
        <span key={advice} className="dim">
          {advice}
        </span>
      ))}
      {check.command_suggestions.map(command => (
        <Fragment key={command}>{copyChip(command)}</Fragment>
      ))}
    </div>
    {pill(CHECK_PILLS[check.status][0], CHECK_PILLS[check.status][1])}
  </li>
);

// The checks that did not pass, problems first, each with what the command advises.
export function openChecks(checks: SSHDebugCheck[]) {
  const open = checks
    .filter(check => check.status !== "ok")
    .sort((left, right) => Number(right.status === "error") - Number(left.status === "error"));
  if (open.length === 0) return null;
  return <ul className="session-list">{open.map(checkRow)}</ul>;
}

// The SSH page's own drawing of the same checks: a problem is shown, since it is what to act on. A check that could not be read is
// detail, so those fold away together with the ones that passed.
export function checkDetails(checks: SSHDebugCheck[]) {
  const problems = checks.filter(check => check.status === "error");
  const unread = checks.filter(check => check.status === "unknown");
  if (problems.length === 0 && unread.length === 0) return null;
  const passed = checks.length - problems.length - unread.length;
  return (
    <div className="network-ssh-problems">
      {problems.length > 0 && <ul className="session-list">{problems.map(checkRow)}</ul>}
      {unread.length > 0 && (
        <details className="fold">
          <summary>
            {icon("chevron", 13)}
            <span>{`${plural(unread.length, "check")} could not be read${passed > 0 ? `, ${passed} passed` : ""}`}</span>
          </summary>
          <ul className="session-list">{unread.map(checkRow)}</ul>
          <div className="project-facts">{passedPills(checks)}</div>
        </details>
      )}
    </div>
  );
}

// The six things that have to hold for a connection to get in, in the order a connection meets them. A step is as bad as its worst check.
export function checkTrack(checks: SSHDebugCheck[]) {
  return (
    <ol className="network-ssh-track">
      {GROUPS.map(([group, label]) => {
        const mine = checks.filter(check => check.group === group);
        const state = mine.some(check => check.status === "error")
          ? "error"
          : mine.some(check => check.status === "unknown")
            ? "unknown"
            : mine.length > 0
              ? "ok"
              : "none";
        const [tone, glyph] = GROUP_MARKS[state];
        const passed = mine.filter(check => check.status === "ok").length;
        return (
          <li key={group} className={tone} title={mine.map(check => `${check.label}: ${check.message}`).join("\n")}>
            <i>{icon(glyph, 15)}</i>
            <strong>{label}</strong>
            <span>{mine.length === 0 ? "Not checked here" : `${passed} of ${mine.length} confirmed`}</span>
          </li>
        );
      })}
    </ol>
  );
}

// `answers` is whether something on this machine answers on the SSH port, asked when the checks could not say whether SSH is on:
// it is what settles the headline then. Undefined while that is not known.
export function verdictOf({ summary, checks }: SSHDebugResult, answers?: boolean) {
  if (summary.ready)
    return {
      tone: "good",
      glyph: "check",
      title: "This machine accepts SSH connections",
      body: `All ${plural(summary.total_checks, "check")} passed.`,
    };
  if (summary.has_errors)
    return {
      tone: "bad",
      glyph: "alert",
      title: `${plural(summary.error_count, "problem")} in the way of SSH connections`,
      body: "What is wrong is listed below, with what to do about each.",
    };
  const confirmed = checks.filter(check => check.status === "ok").length;
  const unread = `${confirmed} of ${plural(summary.total_checks, "check")} passed. The rest could not be read without administrator rights.`;
  if (answers === true)
    return { tone: "good", glyph: "check", title: "SSH looks switched on", body: `Something on this machine answers on the SSH port. ${unread}` };
  if (answers === false)
    return { tone: "", glyph: "power", title: "SSH looks switched off", body: `Nothing on this machine answers on the SSH port. ${unread}` };
  return {
    tone: "warn",
    glyph: "info",
    title: "SSH could not be confirmed",
    body: `${unread} This machine may or may not accept connections.`,
  };
}

// Whether SSH is switched on, as far as the checks can tell: "on", "off", or "unknown" when the one that says so could not be read.
export function serviceState(checks: SSHDebugCheck[]) {
  const service = checks.filter(check => check.group === "service");
  if (service.some(check => check.status === "error")) return "off";
  return service.length > 0 && service.every(check => check.status === "ok") ? "on" : "unknown";
}
