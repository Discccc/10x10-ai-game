
from pydantic import ValidationError

from agents.llm.tools.place_piece import PlacePieceTool
from agents.llm.tools.schemas import PlacePieceArgs
from game.environment import GameEnvironment
from game.schemas import StepResult


def test_successful_place():
    """测试正常参数验证和工具执行"""

    print("\n========== 测试一：正常放置 ==========")

    # 1. 创建游戏环境
    env = GameEnvironment(seed=42)

    # 2. 创建工具并注入游戏环境
    tool = PlacePieceTool(env)

    # 3. 获取初始状态
    before = env.get_state_snapshot()

    # 4. 准备模型返回的原始参数
    raw_arguments = {
        "piece_index": 0,
        "anchor_row": 0,
        "anchor_col": 0
    }

    # 5. 调用继承自 BaseTool 的参数验证方法
    validated_args = tool.validate_args(raw_arguments)

    assert isinstance(validated_args, PlacePieceArgs)
    print("[PASS] 参数验证成功")
    print("验证结果：", validated_args)

    # 6. 执行具体工具
    result = tool.execute(validated_args)

    # 7. 检查执行结果
    assert isinstance(result, StepResult)
    assert result.success is True, result.error

    print("[PASS] PlacePieceTool 执行成功")
    print("执行结果：", result)

    # 8. 检查游戏状态是否发生变化
    after = env.get_state_snapshot()

    assert before.board != after.board
    assert after.available_pieces[0] is None

    print("[PASS] 棋盘状态发生变化")
    print("[PASS] 对应方块槽位已经消耗")


def test_invalid_arguments():
    """测试 Pydantic 参数验证失败"""

    print("\n========== 测试二：非法参数 ==========")

    env = GameEnvironment(seed=42)
    tool = PlacePieceTool(env)

    before = env.get_state_snapshot()

    # piece_index 超出允许范围
    raw_arguments = {
        "piece_index": 5,
        "anchor_row": 0,
        "anchor_col": 0
    }

    try:
        tool.validate_args(raw_arguments)

    except ValidationError as exc:
        print("[PASS] 成功拒绝非法参数")
        print("错误信息：", exc)

    else:
        raise AssertionError("非法参数没有被 Pydantic 拒绝")

    # 验证失败不应该影响游戏状态
    after = env.get_state_snapshot()

    assert before.board == after.board
    assert before.available_pieces == after.available_pieces

    print("[PASS] 参数验证失败，没有改变游戏状态")


def test_illegal_game_action():
    """测试参数合法，但游戏动作不合法"""

    print("\n========== 测试三：游戏规则拒绝非法动作 ==========")

    env = GameEnvironment(seed=42)
    tool = PlacePieceTool(env)

    before = env.get_state_snapshot()

    piece = before.available_pieces[0]
    assert piece is not None

    # 动态计算一个越界位置
    max_row = max(row for row, col in piece)
    max_col = max(col for row, col in piece)

    if max_row > 0:
        anchor_row = 10 - max_row
        anchor_col = 0
    else:
        anchor_row = 0
        anchor_col = 10 - max_col

    raw_arguments = {
        "piece_index": 0,
        "anchor_row": anchor_row,
        "anchor_col": anchor_col
    }

    # 参数本身符合 Pydantic Schema
    validated_args = tool.validate_args(raw_arguments)

    print("[PASS] 参数结构验证通过")

    # 但实际放置位置越界
    result = tool.execute(validated_args)

    assert isinstance(result, StepResult)
    assert result.success is False

    print("[PASS] GameEnvironment 成功拒绝非法动作")
    print("错误信息：", result.error)

    # 检查事务安全性
    after = env.get_state_snapshot()

    assert before.board == after.board
    assert before.available_pieces == after.available_pieces

    print("[PASS] 非法动作没有破坏原始游戏状态")


if __name__ == "__main__":

    print("=" * 55)
    print("PlacePieceTool 集成测试开始")
    print("=" * 55)

    test_successful_place()
    test_invalid_arguments()
    test_illegal_game_action()

    print("\n" + "=" * 55)
    print("所有 PlacePieceTool 集成测试通过！")
    print("=" * 55)
