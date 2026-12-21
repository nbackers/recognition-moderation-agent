"""Create the Foundry prompt agents for Recognition with Responsible Moderation, and call one.

    python foundry/provision.py --dry-run           print the definitions, call nothing
    python foundry/provision.py                     create a new version of each agent
    python foundry/provision.py --invoke FILE.json  send one analyst input to the Moderation Analyst

Requires azure-ai-projects 2.x and azure-identity for the live paths (pip install azure-ai-projects
azure-identity). Sign in with `az login`; the script uses DefaultAzureCredential, so it runs under a
managed identity in Azure with no keys. Each run creates new agent versions and overwrites nothing.
Pin the versions that pass your evaluation in AGENT_VERSIONS.

Environment:
    FOUNDRY_PROJECT_ENDPOINT   ${{FOUNDRY_PROJECT_ENDPOINT}}
    FOUNDRY_MODEL_DEPLOYMENT   ${{FOUNDRY_MODEL_DEPLOYMENT}}
    FOUNDRY_RAI_POLICY         optional, the guardrail (RAI policy) to attach to both agents
    AGENT_NAME_PREFIX          optional, for example "contoso-awards-dev"

Class and method names match azure-ai-projects 2.x at the time of writing. Verify them against the
SDK version you install; they have changed between previews.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent


def load_config() -> dict[str, Any]:
    return json.loads((HERE / "agents.json").read_text(encoding="utf-8"))


def agent_name(key: str, prefix: str | None) -> str:
    return f"{prefix}-{key}" if prefix else f"contoso-awards-{key}"


def build_specs(env: dict[str, str] | None = None) -> list[dict[str, Any]]:
    """Plain-dict specs with no SDK import, so the dry run works anywhere."""
    env = dict(os.environ if env is None else env)
    cfg = load_config()
    common = (HERE / "_common.md").read_text(encoding="utf-8").strip()
    specs = []
    for key, a in cfg["agents"].items():
        schema_path = HERE / "schemas" / f"{a['schema']}.schema.json"
        specs.append({
            "key": key,
            "name": agent_name(key, env.get(cfg["name_prefix_env"])),
            "description": a["description"],
            "model": env.get(cfg["model_env"]) or f"<{cfg['model_env']}>",
            "instructions": common + "\n\n" + (HERE / a["instructions"]).read_text(encoding="utf-8").strip(),
            "temperature": a.get("temperature"),
            "schema_name": a["schema"].replace("-", "_"),
            "schema": json.loads(schema_path.read_text(encoding="utf-8")),
            "rai_policy": env.get(cfg["rai_policy_env"]) or None,
        })
    return specs


def to_definition(spec: dict[str, Any]):
    """azure-ai-projects 2.x prompt agent definition with a strict JSON schema response format."""
    from azure.ai.projects import models as m  # noqa: PLC0415 - optional dependency

    kwargs: dict[str, Any] = {
        "model": spec["model"],
        "instructions": spec["instructions"],
        "text": m.PromptAgentDefinitionTextOptions(
            format=m.TextResponseFormatJsonSchema(name=spec["schema_name"], schema=spec["schema"], strict=True),
        ),
    }
    if spec["temperature"] is not None:
        kwargs["temperature"] = spec["temperature"]
    if spec["rai_policy"]:
        kwargs["rai_config"] = m.RaiConfig(rai_policy_name=spec["rai_policy"])
    return m.PromptAgentDefinition(**kwargs)


def provision(dry_run: bool) -> list[dict[str, str]]:
    specs = build_specs()
    if dry_run:
        for s in specs:
            print(json.dumps({k: v for k, v in s.items() if k != "instructions"} | {"instructions_chars": len(s["instructions"])}, indent=2))
        return [{"name": s["name"], "version": "dry-run"} for s in specs]

    from azure.ai.projects import AIProjectClient  # noqa: PLC0415
    from azure.identity import DefaultAzureCredential  # noqa: PLC0415

    created = []
    with DefaultAzureCredential() as cred, AIProjectClient(endpoint=os.environ["FOUNDRY_PROJECT_ENDPOINT"], credential=cred) as project:
        for s in specs:
            v = project.agents.create_version(
                agent_name=s["name"],
                definition=to_definition(s),
                description=s["description"],
                metadata={"solution": "contoso-values-awards", "schema": s["schema_name"]},
            )
            created.append({"name": s["name"], "version": str(v.version)})
            print(f"{s['name']}: version {v.version}")
    return created


def invoke(input_file: Path, agent_key: str = "moderation-analyst") -> str:
    """Send one prepared input (built by analystInput in src/pipeline.js) and print the raw reply.

    The reply is untrusted: validate it with the same schema and guards before use. This script
    does not, on purpose, so you can see exactly what the model returns.
    """
    from azure.ai.projects import AIProjectClient  # noqa: PLC0415
    from azure.identity import DefaultAzureCredential  # noqa: PLC0415

    cfg = load_config()
    name = agent_name(agent_key, os.environ.get(cfg["name_prefix_env"]))
    version = json.loads(os.environ.get("AGENT_VERSIONS", "{}")).get(agent_key)
    ref = {"type": "agent_reference", "name": name}
    if version:
        ref["version"] = version
    body = input_file.read_text(encoding="utf-8")
    with DefaultAzureCredential() as cred, AIProjectClient(endpoint=os.environ["FOUNDRY_PROJECT_ENDPOINT"], credential=cred) as project:
        openai = project.get_openai_client()
        response = openai.responses.create(input=body, extra_body={"agent_reference": ref})
        print(response.output_text)
        return response.output_text


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--invoke", type=Path)
    p.add_argument("--agent", default="moderation-analyst", choices=list(load_config()["agents"]))
    args = p.parse_args(argv)
    if args.invoke:
        invoke(args.invoke, args.agent)
    else:
        provision(args.dry_run)
    return 0


if __name__ == "__main__":
    sys.exit(main())
