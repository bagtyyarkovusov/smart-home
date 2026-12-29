"""Read-only log interface. The default never sends household events off-device."""

from collections import Counter
from typing import Literal, Protocol

from pydantic import Field

from app.scenes import Policy

type Operation = Literal["summarize", "analyze", "ask"]


class LogQuery(Policy):
    language: Literal["en", "zh"] = "zh"
    question: str = Field("", max_length=500)


class LogProvider(Protocol):
    name: str

    def answer(
        self, operation: Operation, query: LogQuery, entries: list[dict]
    ) -> str: ...


class LocalLogs:
    name = "local"

    def answer(self, operation: Operation, query: LogQuery, entries: list[dict]) -> str:
        english = query.language == "en"

        def say(zh, en):
            return en if english else zh

        if not entries:
            return say("暂无活动记录。", "There is no activity yet.")
        commands = [e for e in entries if e["type"] == "command"]
        counts = Counter(e["status"] for e in commands)
        failed = [e for e in commands if e["status"] in {"timed_out", "rejected"}]
        scenes = [
            e for e in entries if e["type"] == "scene" and e["status"] != "pending"
        ]
        alerts = [e for e in scenes if e["status"] in {"partial", "failed"}]
        n = len(entries)
        question = query.question.lower() if operation == "ask" else ""

        def asks(*terms):
            return any(t in question for t in terms)

        summary = say(
            f"最近 {n} 条记录中，{counts['succeeded']} 条命令成功，"
            f"{counts['timed_out']} 条超时，{counts['rejected']} 条被拒绝。"
            f"{len(scenes)} 次场景执行中有 {len(alerts)} 次未完全成功。",
            f"Last {n} entries · {counts['succeeded']} confirmed, "
            f"{counts['timed_out']} timed out, {counts['rejected']} rejected. "
            f"{len(alerts)} of {len(scenes)} finished scene runs had failures.",
        )
        if operation == "analyze" or asks(
            "异常", "失败", "超时", "拒绝", "timeout", "fail", "reject", "timed out"
        ):
            offline = sum(e["status"] == "offline" for e in entries)
            summary += say(
                f" 传感器离线记录 {offline} 条。",
                f" Sensor offline entries: {offline}.",
            )
            if failed:
                names = ", ".join(
                    device
                    for device, _ in Counter(e["deviceId"] for e in failed).most_common(
                        3
                    )
                )
                summary += say(
                    f" 请检查设备连接和参数范围：{names}。",
                    f" Check device connectivity and accepted ranges for {names}.",
                )
            return summary
        if asks(
            "为什么",
            "自动",
            "温度",
            "湿度",
            "why",
            "automatic",
            "humidity",
            "temperature",
        ):
            latest = next((e for e in entries if e["status"] == "automatic"), None)
            if not latest:
                return say("最近没有自动调控记录。", "No recent automatic adjustments.")
            return (
                say("最近一次自动调控", "Latest automatic adjustment")
                + f" · {latest['time']} · {latest['deviceId']} · "
                + latest["english" if english else "message"]
            )
        if asks("场景", "scene") and scenes:
            latest = scenes[0]
            return (
                latest["english" if english else "message"]
                + f" · {latest['time']} · {latest['status']}"
            )
        if operation == "ask":
            return (
                say(
                    "仅支持近期摘要、超时、场景和自动调控查询。",
                    "Ask about totals, timeouts, scenes and automation. ",
                )
                + summary
            )
        return summary
