
import json

from agents.llm.tools.place_piece import PlacePieceTool
from game.environment import GameEnvironment


def test_tool_definition_structure():
    """测试工具定义的整体结构"""

    print("\n========== 测试一：工具定义结构 ==========")

    env = GameEnvironment(seed=42)
    tool = PlacePieceTool(env)

    tool_definition = tool.build_openai_tool_definition()

    # 检查返回类型
    assert isinstance(tool_definition, dict)
    print("[PASS] 返回类型为 dict")

    # 检查最外层结构
    assert tool_definition["type"] == "function"
    assert "function" in tool_definition

    print("[PASS] Function Calling 外层结构正确")

    # 检查 function 内部结构
    function = tool_definition["function"]

    assert "name" in function
    assert "description" in function
    assert "parameters" in function

    print("[PASS] function 内部字段完整")


def test_tool_metadata():
    """测试工具元数据是否正确"""

    print("\n========== 测试二：工具元数据 ==========")

    env = GameEnvironment(seed=42)
    tool = PlacePieceTool(env)

    tool_definition = tool.build_openai_tool_definition()

    function = tool_definition["function"]

    # 检查工具名称
    assert function["name"] == "place_piece"
    print("[PASS] 工具名称正确")

    # 检查工具描述
    # MM-P2-FIX-02: 描述在原有语义之上增加了单次调用契约，因此改为断言
    # 原句仍在开头，且单步约束确实写入了工具定义（而不仅依赖系统提示词）。
    assert function["description"].startswith("在棋盘上放置当前这一个方块")
    assert "只能调用本工具一次" in function["description"]
    assert "禁止并行调用" in function["description"]
    print("[PASS] 工具描述正确（含单次调用契约）")


def test_parameters_schema():
    """测试 Pydantic JSON Schema 是否正确嵌入"""

    print("\n========== 测试三：参数 Schema ==========")

    env = GameEnvironment(seed=42)
    tool = PlacePieceTool(env)

    tool_definition = tool.build_openai_tool_definition()

    parameters = tool_definition["function"]["parameters"]

    # 检查 Schema 类型
    assert parameters["type"] == "object"
    print("[PASS] 参数 Schema 类型正确")

    # 检查三个参数是否完整
    properties = parameters["properties"]

    expected_fields = {
        "piece_index",
        "anchor_row",
        "anchor_col"
    }

    assert set(properties.keys()) == expected_fields
    print("[PASS] 三个参数字段完整")

    # 检查参数类型
    for field_name in expected_fields:
        assert properties[field_name]["type"] == "integer"

    print("[PASS] 所有参数类型均为 integer")

    # 检查参数范围
    assert properties["piece_index"]["minimum"] == 0
    assert properties["piece_index"]["maximum"] == 2

    assert properties["anchor_row"]["minimum"] == 0
    assert properties["anchor_row"]["maximum"] == 9

    assert properties["anchor_col"]["minimum"] == 0
    assert properties["anchor_col"]["maximum"] == 9

    print("[PASS] 所有参数约束正确")

    # 检查必填字段
    required_fields = set(parameters["required"])

    assert required_fields == expected_fields

    print("[PASS] 必填字段正确")

    # 检查是否禁止额外字段
    assert parameters["additionalProperties"] is False

    print("[PASS] 额外字段限制正确")


def test_json_serialization():
    """测试工具定义能否序列化为 JSON"""

    print("\n========== 测试四：JSON 序列化 ==========")

    env = GameEnvironment(seed=42)
    tool = PlacePieceTool(env)

    tool_definition = tool.build_openai_tool_definition()

    # 模拟 SDK 接收 Python dict 后的 JSON 序列化
    json_string = json.dumps(
        tool_definition,
        ensure_ascii=False
    )

    assert isinstance(json_string, str)

    print("[PASS] 工具定义可以序列化为 JSON")

    # 再将 JSON 解析回 Python dict
    restored_definition = json.loads(json_string)

    assert restored_definition == tool_definition

    print("[PASS] JSON 序列化与反序列化结果一致")


if __name__ == "__main__":

    print("=" * 55)
    print("BaseTool 工具定义测试开始")
    print("=" * 55)

    test_tool_definition_structure()
    test_tool_metadata()
    test_parameters_schema()
    test_json_serialization()

    print("\n" + "=" * 55)
    print("所有工具定义测试通过！")
    print("=" * 55)
