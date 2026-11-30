
import json
import os

from dotenv import load_dotenv

load_dotenv()

from agents.llm.llm_client import LLMClient
from agents.llm.tools.place_piece import PlacePieceTool


def main():
    # 1. 初始化 LLMClient
    api_key = os.getenv("DEEPSEEK_API_KEY")
    base_url = os.getenv("BASE_URL")

    if not api_key:
        raise ValueError("未找到 DEEPSEEK_API_KEY")

    if not base_url:
        raise ValueError("未找到 BASE_URL")

    model = "deepseek-flash"

    llm = LLMClient(
        api_key=api_key,
        base_url=base_url,
        model=model,
        timeout=30
    )

    # 2. 创建 PlacePieceTool
    # 本次只生成工具定义，不执行工具，因此不需要真实环境
    place_piece_tool = PlacePieceTool(env=None)

    # 3. 获取 OpenAI Function Calling 工具定义
    tool_definition = place_piece_tool.build_openai_tool_definition()

    tools = [tool_definition]

    print("工具定义已生成：")
    print(json.dumps(tools, ensure_ascii=False, indent=2))

    # 4. 构建测试消息
    messages = [
        {
            "role": "system",
            "content": (
                "你是一个10×10方块消除游戏AI。"
                "现在进行工具调用测试。"
                "你必须调用 place_piece 工具一次，"
                "不能直接使用自然语言回答。"
            )
        },
        {
            "role": "user",
            "content": (
                "请调用 place_piece 工具，"
                "参数必须为："
                "piece_index=1，"
                "anchor_row=4，"
                "anchor_col=2。"
            )
        }
    ]

    # 5. 向 DeepSeek 发送工具调用请求
    response = llm.chat(
        messages=messages,
        tools=tools,
        tool_choice="auto"
    )

    # 6. 检查模型响应
    choice = response.choices[0]
    message = choice.message

    print("\nfinish_reason:", choice.finish_reason)
    print("模型普通文本响应:", message.content)

    # 7. 检查是否成功返回 tool_calls
    if choice.finish_reason != "tool_calls":
        raise AssertionError("模型没有以 tool_calls 结束本次响应")

    if not message.tool_calls:
        raise AssertionError("模型没有返回 tool_calls")

    if len(message.tool_calls) != 1:
        raise AssertionError(
            f"预期返回一个工具调用，实际返回 {len(message.tool_calls)} 个"
        )

    tool_call = message.tool_calls[0]

    # 8. 检查工具名称
    print("\n工具名称:", tool_call.function.name)
    print("Tool Call ID:", tool_call.id)

    if tool_call.function.name != "place_piece":
        raise AssertionError("模型调用了错误的工具")

    # 9. 解析模型返回的 JSON 参数
    arguments = json.loads(tool_call.function.arguments)

    print("\n模型返回的原始参数:")
    print(arguments)

    # 10. 使用已有的 Pydantic Schema 验证参数
    validated_args = place_piece_tool.validate_args(arguments)

    print("\nPydantic 验证后的参数:")
    print(validated_args)

    # 11. 检查参数是否符合预期
    assert validated_args.piece_index == 1
    assert validated_args.anchor_row == 4
    assert validated_args.anchor_col == 2

    print("\n✅ DeepSeek Tool Calling 测试全部通过！")


if __name__ == "__main__":
    main()
