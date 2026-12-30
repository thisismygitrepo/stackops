import json
import sys
from contextlib import nullcontext, redirect_stdout
from pathlib import Path
from typing import Final, TypedDict, cast, get_args

from rich.console import Console
from rich.progress import BarColumn, MofNCompleteColumn, Progress, SpinnerColumn, TextColumn, TimeElapsedColumn

from stackops.scripts.python.helpers.helpers_agents.agents_doctor.html_report import show_doctor_html_report
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.mcp_servers import DoctorMcpServer, declared_mcp_servers
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import (
    DoctorAgent,
    DoctorReport,
    DoctorResourceFocus,
    DoctorResourcePayload,
    DoctorSupportLevel,
)
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.registry import resolve_doctor_definitions
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.rich_output import render_doctor_reports
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.scanning import build_doctor_report


_DOCTOR_RESOURCE_FOCUSES: Final[tuple[DoctorResourceFocus, ...]] = cast(
    tuple[DoctorResourceFocus, ...], get_args(DoctorResourceFocus)
)


class DoctorExecutablePayload(TypedDict):
    name: str
    installed: bool
    path: str | None
    version: str | None
    error: str | None


class DoctorReportPayload(TypedDict):
    agent: DoctorAgent
    display_name: str
    support_level: DoctorSupportLevel
    directory: str
    project_root: str
    executable: DoctorExecutablePayload
    resources: list[DoctorResourcePayload]
    mcp_servers: list[DoctorMcpServer]
    coverage_notes: tuple[str, ...]
    notes: tuple[str, ...]
    errors: tuple[str, ...]


def resolve_resource_focuses(*, requested_resources: str) -> tuple[DoctorResourceFocus, ...]:
    raw_focuses = tuple(resource.strip().casefold() for resource in requested_resources.split(","))
    if any(resource == "" for resource in raw_focuses):
        raise ValueError("Resource focuses must be a comma-separated list without empty entries")
    unsupported_focuses = tuple(resource for resource in raw_focuses if resource not in _DOCTOR_RESOURCE_FOCUSES)
    if len(unsupported_focuses) > 0:
        supported_focuses = ", ".join(_DOCTOR_RESOURCE_FOCUSES)
        raise ValueError(f"Unsupported resource focus: {unsupported_focuses[0]}. Supported focuses: {supported_focuses}")
    resource_focuses = cast(tuple[DoctorResourceFocus, ...], tuple(dict.fromkeys(raw_focuses)))
    if "all" in resource_focuses and len(resource_focuses) > 1:
        raise ValueError("Do not mix 'all' with specific resource focuses")
    return resource_focuses


def run_doctor(*, requested_agent: str, working_directory: Path, requested_resources: str, json_output: bool, html_output: bool) -> bool:
    definitions = resolve_doctor_definitions(requested_agent=requested_agent)
    resource_focuses = resolve_resource_focuses(requested_resources=requested_resources)
    console = Console(stderr=json_output)
    reports: list[DoctorReport] = []
    with Progress(
        SpinnerColumn(), TextColumn("{task.description}"), BarColumn(), MofNCompleteColumn(), TextColumn("agents"), TimeElapsedColumn(),
        console=console, disable=not console.is_terminal,
    ) as progress:
        task_id = progress.add_task("Inspecting agents", total=len(definitions))
        for index, definition in enumerate(definitions, start=1):
            description = f"""Inspecting {definition.display_name}"""
            progress.update(task_id, description=description, refresh=True)
            if not console.is_terminal:
                console.print(f"""[{index}/{len(definitions)}] {description}""", markup=False)
            with redirect_stdout(sys.stderr) if json_output else nullcontext():
                reports.append(build_doctor_report(definition=definition, working_directory=working_directory))
            progress.advance(task_id)
        progress.update(task_id, description="Inspection finished", refresh=True)
    if json_output:
        payload: list[DoctorReportPayload] = [
            {
                "agent": report.definition.agent,
                "display_name": report.definition.display_name,
                "support_level": report.definition.support_level,
                "directory": str(report.context.working_directory),
                "project_root": str(report.context.project_root),
                "executable": {
                    "name": report.definition.executable,
                    "installed": report.executable.installed,
                    "path": str(report.executable.path) if report.executable.path is not None else None,
                    "version": report.executable.version,
                    "error": report.executable.error,
                },
                "resources": [
                    {
                        "kind": resource.kind,
                        "is_mcp": resource.is_mcp,
                        "name": resource.name,
                        "origin": resource.origin,
                        "state": resource.state,
                        "path": str(resource.path),
                        "detail": resource.detail,
                    }
                    for resource in report.resources
                    if "all" in resource_focuses or resource.kind in resource_focuses or resource.is_mcp and "mcp" in resource_focuses
                ],
                "mcp_servers": declared_mcp_servers(report=report) if "all" in resource_focuses or "mcp" in resource_focuses else [],
                "coverage_notes": report.definition.notes,
                "notes": report.inspection_notes,
                "errors": report.inspection_errors,
            }
            for report in reports
        ]
        print(json.dumps(payload, ensure_ascii=False))
    elif html_output:
        report_path = show_doctor_html_report(reports=reports, resource_focuses=resource_focuses)
        console.print(f"""HTML report: {report_path}""", markup=False, highlight=False, soft_wrap=True)
    else:
        render_doctor_reports(console=console, reports=reports, resource_focuses=resource_focuses)
    return not any(report.inspection_errors for report in reports)
