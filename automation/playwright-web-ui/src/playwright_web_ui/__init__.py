"""Public API for the synchronous Playwright Web UI executor."""

from __future__ import annotations

import pytest

from playwright_web_ui.manifest import (
    AutomationCase,
    BusinessRecord,
    CaseKey,
    ExecutionManifest,
    ManifestError,
    load_execution_manifest,
)
from playwright_web_ui.runtime_identity import AutomationRuntimeIdentity, RuntimeIdentityError
from playwright_web_ui.suite import SuiteDefinition, SuiteRegistryError


def automation_case(
    *,
    project_id: str,
    feature_id: str,
    case_id: str,
) -> pytest.MarkDecorator:
    """Bind a pytest test function to a canonical (project_id, feature_id, case_id) entry."""
    return pytest.mark.automation_case(
        project_id=project_id,
        feature_id=feature_id,
        case_id=case_id,
    )


__all__ = [
    "AutomationCase",
    "AutomationRuntimeIdentity",
    "BusinessRecord",
    "CaseKey",
    "ExecutionManifest",
    "ManifestError",
    "RuntimeIdentityError",
    "SuiteDefinition",
    "SuiteRegistryError",
    "automation_case",
    "load_execution_manifest",
]
