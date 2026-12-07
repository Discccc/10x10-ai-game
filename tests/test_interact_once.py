
import numpy as np
from unittest.mock import patch, call

from game.environment import GameEnvironment
from game.state import GameState
from agents.q_learning.linear_q_agent import LinearQAgent
from agents.q_learning.linear_q_trainer import LinearQTrainer


def expect_runtime_error(func, expected_message):
    """验证函数是否抛出指定的 RuntimeError"""

    try:
        func()
    except RuntimeError as error:
        assert expected_message in str(error)
    else:
        raise AssertionError(
            f"预期发生 RuntimeError：{expected_message}"
        )


def test_successful_interaction():
    """测试一：正常完成一次游戏交互"""

    print("\n========== 测试一：正常单步交互 ==========")

    environment = GameEnvironment(seed=42)
    agent = LinearQAgent()
    trainer = LinearQTrainer(environment, agent)

    # 保存执行前的状态
    state_before = environment.game_state
    board_before = state_before.board.grid.copy()

    initial_legal_actions = environment.get_legal_actions(
        state_before
    )

    assert initial_legal_actions

    # 模拟 Agent 的探索率和动作选择
    with patch.object(
        agent, "get_epsilon", return_value=0.25
    ) as epsilon_mock:

        with patch.object(
            agent,
            "select_action",
            side_effect=lambda state, legal_actions, epsilon:
                legal_actions[0]
        ) as action_mock:

            result = trainer.interact_once()

    # 验证 Epsilon 使用初始全局步数 0
    epsilon_mock.assert_called_once_with(0)

    # 验证 Agent 选择动作
    action_mock.assert_called_once()

    assert result["epsilon"] == 0.25

    # 验证动作合法
    assert result["action"] in initial_legal_actions

    # 验证环境执行成功
    assert result["result"].success is True

    # 验证奖励
    assert result["reward"] == result["result"].score_gained

    # 验证状态类型
    assert isinstance(result["state"], GameState)
    assert isinstance(result["next_state"], GameState)

    # 验证旧状态和新状态不是同一个对象
    assert result["state"] is state_before
    assert result["next_state"] is environment.game_state
    assert result["next_state"] is not state_before

    # 验证旧棋盘没有被修改
    np.testing.assert_array_equal(
        state_before.board.grid,
        board_before
    )

    # 验证方块槽位的消耗只发生在新状态中
    piece_index = result["action"][0]

    assert state_before.available_pieces[piece_index] is not None
    assert result["next_state"].available_pieces[piece_index] is None

    # 验证 Snapshot 和真实新状态一致
    assert (
        result["result"].state.board
        == result["next_state"].board.grid.tolist()
    )

    # 验证游戏结束标记
    assert result["done"] == result["next_state"].game_over

    # 验证全局训练步数
    assert trainer.total_steps == 1

    print("动作：", result["action"])
    print("Reward：", result["reward"])
    print("Epsilon：", result["epsilon"])
    print("Done：", result["done"])
    print("Total Steps：", trainer.total_steps)

    print("测试一通过！")


def test_epsilon_uses_global_steps():
    """测试二：Epsilon 是否使用持续累计的全局步数"""

    print("\n========== 测试二：全局步数与 Epsilon ==========")

    environment = GameEnvironment(seed=43)
    agent = LinearQAgent()
    trainer = LinearQTrainer(environment, agent)

    with patch.object(
        agent,
        "get_epsilon",
        side_effect=[0.8, 0.7]
    ) as epsilon_mock:

        with patch.object(
            agent,
            "select_action",
            side_effect=lambda state, legal_actions, epsilon:
                legal_actions[0]
        ):

            result_1 = trainer.interact_once()
            result_2 = trainer.interact_once()

    # 第一次决策使用 total_steps = 0
    # 第二次决策使用 total_steps = 1
    assert epsilon_mock.call_args_list == [
        call(0),
        call(1)
    ]

    assert result_1["epsilon"] == 0.8
    assert result_2["epsilon"] == 0.7

    assert trainer.total_steps == 2

    print("第一次 Epsilon：", result_1["epsilon"])
    print("第二次 Epsilon：", result_2["epsilon"])
    print("累计训练步数：", trainer.total_steps)

    print("测试二通过！")


def test_no_legal_actions():
    """测试三：没有合法动作时拒绝交互"""

    print("\n========== 测试三：空合法动作处理 ==========")

    environment = GameEnvironment(seed=42)
    agent = LinearQAgent()
    trainer = LinearQTrainer(environment, agent)

    # 人为填满棋盘，制造没有合法动作的情况
    environment.game_state.board.grid[:, :] = 1

    legal_actions = environment.get_legal_actions(
        environment.game_state
    )

    assert legal_actions == []

    with patch.object(
        agent, "get_epsilon"
    ) as epsilon_mock:

        with patch.object(
            agent, "select_action"
        ) as action_mock:

            expect_runtime_error(
                trainer.interact_once,
                "当前没有合法动作"
            )

    # 没有合法动作时不应该调用 Agent
    epsilon_mock.assert_not_called()
    action_mock.assert_not_called()

    # 步数不能增加
    assert trainer.total_steps == 0

    print("没有合法动作时正确拒绝交互")
    print("Total Steps：", trainer.total_steps)

    print("测试三通过！")


def test_failed_action_does_not_increment_steps():
    """测试四：动作执行失败时不增加训练步数"""

    print("\n========== 测试四：动作执行失败处理 ==========")

    environment = GameEnvironment(seed=42)
    agent = LinearQAgent()
    trainer = LinearQTrainer(environment, agent)

    state_before = environment.game_state
    board_before = state_before.board.grid.copy()

    with patch.object(
        agent,
        "get_epsilon",
        return_value=0.5
    ):

        with patch.object(
            agent,
            "select_action",
            return_value=(999, 0, 0)
        ):

            expect_runtime_error(
                trainer.interact_once,
                "动作执行失败"
            )

    # 验证环境没有提交错误动作
    assert environment.game_state is state_before

    np.testing.assert_array_equal(
        environment.game_state.board.grid,
        board_before
    )

    # 失败动作不能计入训练步数
    assert trainer.total_steps == 0

    print("失败动作已正确拦截")
    print("Total Steps：", trainer.total_steps)

    print("测试四通过！")


if __name__ == "__main__":

    print("\n========== LinearQTrainer 单步交互测试开始 ==========")

    test_successful_interaction()

    test_epsilon_uses_global_steps()

    test_no_legal_actions()

    test_failed_action_does_not_increment_steps()

    print("\n========== 全部测试通过！ ==========")
