import os
from typing import Literal, assert_never

from stackops.utils.schemas.fire_agents.fire_agents_types import PROVIDER

type FreehandApi = Literal["openai-responses", "anthropic", "openai-chat"]


def freehand_provider_arguments(*, provider: PROVIDER, model: str | None) -> list[str]:
    # Freehand's command line names an API kind, an address and a key variable, never a service.
    # The addresses are those of Freehand's own service presets, else of the provider registry these provider names come from.
    if provider == "openai":
        return ["--provider", "openai-responses"]
    if provider == "anthropic":
        return ["--provider", "anthropic"]
    if model is None:
        raise ValueError(f"""Freehand needs --model with the provider '{provider}'.""")
    route: tuple[FreehandApi, str, str]
    match provider:
        case "azure" | "azure-openai-responses":
            address = os.environ.get("AZURE_OPENAI_BASE_URL", "").strip().rstrip("/")
            resource = os.environ.get("AZURE_OPENAI_RESOURCE_NAME", "").strip()
            if not address and not resource:
                raise ValueError("Freehand reaches Azure OpenAI at AZURE_OPENAI_BASE_URL, or at the resource named in AZURE_OPENAI_RESOURCE_NAME; set one of them.")
            route = ("openai-responses", address or f"""https://{resource}.openai.azure.com/openai/v1""", "AZURE_OPENAI_API_KEY")
        case "aws" | "amazon-bedrock":
            region = os.environ.get("AWS_REGION", "").strip() or os.environ.get("AWS_DEFAULT_REGION", "").strip()
            if not region:
                raise ValueError("Freehand reaches Amazon Bedrock in the region named in AWS_REGION or AWS_DEFAULT_REGION; set one of them.")
            if "claude" in model:
                route = ("anthropic", f"""https://bedrock-runtime.{region}.amazonaws.com/anthropic""", "AWS_BEARER_TOKEN_BEDROCK")
            else:
                route = ("openai-chat", f"""https://bedrock-runtime.{region}.amazonaws.com/openai/v1""", "AWS_BEARER_TOKEN_BEDROCK")
        case "opencode" | "opencode-go":
            raise ValueError(
                f"""Freehand cannot be pointed at '{provider}' from the command line: that service puts each model behind a different API, """
                "which the model name does not show. Add the model as a connection in Freehand's own settings and omit --provider."
            )
        case "openrouter":
            route = ("openai-chat", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY")
        case "google":
            route = ("openai-chat", "https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY")
        case "xai":
            route = ("openai-chat", "https://api.x.ai/v1", "XAI_API_KEY")
        case "mistral":
            route = ("openai-chat", "https://api.mistral.ai/v1", "MISTRAL_API_KEY")
        case "groq":
            route = ("openai-chat", "https://api.groq.com/openai/v1", "GROQ_API_KEY")
        case "cerebras":
            route = ("openai-chat", "https://api.cerebras.ai/v1", "CEREBRAS_API_KEY")
        case "vercel-ai-gateway":
            route = ("openai-chat", "https://ai-gateway.vercel.sh/v1", "AI_GATEWAY_API_KEY")
        case "zai":
            route = ("openai-chat", "https://api.z.ai/api/coding/paas/v4", "ZAI_API_KEY")
        case "huggingface":
            route = ("openai-chat", "https://router.huggingface.co/v1", "HF_TOKEN")
        case "kimi-coding":
            route = ("openai-chat", "https://api.kimi.com/coding/v1", "KIMI_API_KEY")
        case "minimax":
            route = ("openai-chat", "https://api.minimax.io/v1", "MINIMAX_API_KEY")
        case "minimax-cn":
            route = ("openai-chat", "https://api.minimax.cn/v1", "MINIMAX_CN_API_KEY")
        case _:
            assert_never(provider)
    return ["--provider", route[0], "--api-base", route[1], "--api-key-env", route[2]]
