"""Chat LLM providers (streaming): openai | gemini | mock."""
import re
from abc import ABC, abstractmethod
from collections.abc import Iterator
from functools import lru_cache

from app.core.config import get_settings

ChatMessage = dict[str, str]  # {"role": "system|user|assistant", "content": "..."}


class LLM(ABC):
    @abstractmethod
    def stream(self, messages: list[ChatMessage]) -> Iterator[str]: ...

    def complete(self, messages: list[ChatMessage]) -> str:
        return "".join(self.stream(messages))


class OpenAILLM(LLM):
    def __init__(self, api_key: str, model: str):
        from openai import OpenAI

        if not api_key:
            raise RuntimeError("OPENAI_API_KEY is not set.")
        self.client = OpenAI(api_key=api_key)
        self.model = model

    def stream(self, messages: list[ChatMessage]) -> Iterator[str]:
        resp = self.client.chat.completions.create(
            model=self.model, messages=messages, temperature=0.2, stream=True
        )
        for event in resp:
            if event.choices and event.choices[0].delta.content:
                yield event.choices[0].delta.content


class GeminiLLM(LLM):
    def __init__(self, api_key: str, model: str):
        from google import genai

        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not set.")
        self.client = genai.Client(api_key=api_key)
        self.model = model

    def stream(self, messages: list[ChatMessage]) -> Iterator[str]:
        from google.genai import types

        system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
        contents = [
            types.Content(
                role="model" if m["role"] == "assistant" else "user",
                parts=[types.Part(text=m["content"])],
            )
            for m in messages
            if m["role"] != "system"
        ]
        stream = self.client.models.generate_content_stream(
            model=self.model,
            contents=contents,
            config=types.GenerateContentConfig(system_instruction=system, temperature=0.2),
        )
        for chunk in stream:
            if chunk.text:
                yield chunk.text


class MockLLM(LLM):
    """Offline stand-in: quotes the top retrieved passage with a citation."""

    def stream(self, messages: list[ChatMessage]) -> Iterator[str]:
        last = messages[-1]["content"]
        if "Rewrite the follow-up" in messages[0]["content"]:
            yield last.split("Follow-up question:")[-1].strip()
            return
        context = messages[0]["content"].split("Context:\n", 1)[-1]
        match = re.search(r"\[1\][^\n]*\n(.+?)(?:\n\n|\Z)", context, re.S)
        if not match:
            yield "I couldn't find that in the document."
            return
        text = f"(mock LLM) According to the document: {match.group(1).strip()[:300]} [1]"
        for word in re.findall(r"\S+\s*", text):
            yield word


@lru_cache
def get_llm() -> LLM:
    s = get_settings()
    if s.llm_provider == "openai":
        return OpenAILLM(s.openai_api_key, s.openai_chat_model)
    if s.llm_provider == "gemini":
        return GeminiLLM(s.gemini_api_key, s.gemini_chat_model)
    return MockLLM()
