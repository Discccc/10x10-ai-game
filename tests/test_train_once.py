
import numpy as np
from unittest.mock import patch

from game.environment import GameEnvironment
from agents.q_learning.linear_q_agent import LinearQAgent
from agents.q_learning.linear_q_trainer import LinearQTrainer


def choose_first_action(state, legal_actions, epsilon):
    """固定选择第一个合法动作，避免随机性干扰测试"""
    assert legal_actions
    return legal_actions[0]


def test_normal_train_once():
    """测试一：真实环境完成一次交互和学习"""

    print("\n========== 测试一：正常单步训练 ==========")

    environment = GameEnvironment(seed=42)

    agent = LinearQAgent(
        learning_rate=0.01,
        gamma=0.9
    )

    # 设置非零初始权重，方便观察更新
    initial_weights = np.array(
        [0.2, -0.8, 2.5, -1.2, 0.6, 0.7],
        dtype=float
    )

    agent.weights = initial_weights.copy()

    trainer = LinearQTrainer(environment, agent)

    state_before = environment.game_state
    board_before = state_before.board.grid.copy()

    # 控制探索率和动作选择
    with patch.object(
        agent, "get_epsilon", return_value=0.25
    ) as epsilon_mock:

        with patch.object(
            agent,
            "select_action",
            side_effect=choose_first_action
        ) as action_mock:

            with patch.object(
                agent,
                "learn",
                wraps=agent.learn
            ) as learn_mock:

                result = trainer.train_once()

    # 1. 验证交互过程
    assert result["result"].success is True
    assert result["epsilon"] == 0.25
    assert result["reward"] == result["result"].score_gained

    epsilon_mock.assert_called_once_with(0)
    action_mock.assert_called_once()

    # 2. 验证状态转移
    assert result["state"] is state_before
    assert result["next_state"] is environment.game_state
    assert result["next_state"] is not state_before

    assert result["done"] == result["next_state"].game_over

    np.testing.assert_array_equal(
        state_before.board.grid,
        board_before
    )

    # 3. 验证 learn() 确实被调用一次
    learn_mock.assert_called_once()

    args = learn_mock.call_args.args

    assert len(args) == 6

    assert args[0] is result["state"]
    assert args[1] == result["action"]
    assert args[2] == result["reward"]
    assert args[3] is result["next_state"]
    assert args[4] == result["next_legal_actions"]
    assert args[5] == result["done"]

    # 4. 验证学习结果
    learning_result = result["learning_result"]

    expected_keys = {
        "features",
        "current_q",
        "td_target",
        "td_error",
        "weights_before",
        "weights_after"
    }

    assert set(learning_result.keys()) == expected_keys

    # 5. 独立验算 TD Learning
    features = learning_result["features"]

    expected_current_q = np.dot(
        initial_weights,
        features
    )

    if result["done"]:
        expected_td_target = result["reward"]
    else:
        next_q_values = []

        for next_action in result["next_legal_actions"]:

            next_features = agent.feature_extractor.extract_features(
                result["next_state"],
                next_action
            )

            next_q = np.dot(
                initial_weights,
                next_features
            )

            next_q_values.append(next_q)

        expected_td_target = (
            result["reward"]
            + agent.gamma * max(next_q_values)
        )

    expected_td_error = (
        expected_td_target - expected_current_q
    )

    expected_weights = (
        initial_weights
        + agent.learning_rate
        * expected_td_error
        * features
    )

    # 验证 Q 值
    assert np.isclose(
        learning_result["current_q"],
        expected_current_q
    )

    # 验证 TD Target
    assert np.isclose(
        learning_result["td_target"],
        expected_td_target
    )

    # 验证 TD Error
    assert np.isclose(
        learning_result["td_error"],
        expected_td_error
    )

    # 验证 Weight 更新
    np.testing.assert_allclose(
        learning_result["weights_before"],
        initial_weights
    )

    np.testing.assert_allclose(
        learning_result["weights_after"],
        expected_weights
    )

    np.testing.assert_allclose(
        agent.weights,
        expected_weights
    )

    # 6. 验证训练步数
    assert trainer.total_steps == 1

    # 展示结果
    print("Action：", result["action"])
    print("Reward：", result["reward"])
    print("Epsilon：", result["epsilon"])

    print("\nFeatures：")
    print(features)

    print("\nCurrent Q：", learning_result["current_q"])
    print("TD Target：", learning_result["td_target"])
    print("TD Error：", learning_result["td_error"])

    print("\n========== Weight 更新明细 ==========")

    print(
        f"{'特征名称':<20}"
        f"{'更新前':>12}"
        f"{'变化量':>12}"
        f"{'更新后':>12}"
    )

    print("-" * 56)

    feature_names = agent.feature_extractor.FEATURE_NAMES

    for name, old, new in zip(
        feature_names,
        learning_result["weights_before"],
        learning_result["weights_after"]
    ):
        print(
            f"{name:<20}"
            f"{old:>12.6f}"
            f"{new-old:>12.6f}"
            f"{new:>12.6f}"
        )

    print("-" * 56)

    print("Total Steps：", trainer.total_steps)
    print("测试一通过！")


def test_learning_result_structure():
    """测试二：交互记录和学习记录是否正确合并"""

    print("\n========== 测试二：返回数据结构 ==========")

    environment = GameEnvironment(seed=43)
    agent = LinearQAgent()
    trainer = LinearQTrainer(environment, agent)

    with patch.object(
        agent, "get_epsilon", return_value=0.3
    ):

        with patch.object(
            agent,
            "select_action",
            side_effect=choose_first_action
        ):

            result = trainer.train_once()

    # 交互记录
    interaction_keys = {
        "state",
        "action",
        "reward",
        "next_state",
        "next_legal_actions",
        "done",
        "epsilon",
        "result"
    }

    # 学习记录
    learning_keys = {
        "features",
        "current_q",
        "td_target",
        "td_error",
        "weights_before",
        "weights_after"
    }

    assert interaction_keys.issubset(result.keys())

    assert "learning_result" in result

    assert set(result["learning_result"].keys()) == learning_keys

    assert trainer.total_steps == 1

    print("交互数据字段完整")
    print("学习数据字段完整")
    print("训练结果合并正确")

    print("测试二通过！")


def test_failed_interaction_does_not_learn():
    """测试三：环境执行失败时不应该进行学习"""

    print("\n========== 测试三：失败动作处理 ==========")

    environment = GameEnvironment(seed=44)
    agent = LinearQAgent()
    trainer = LinearQTrainer(environment, agent)

    state_before = environment.game_state
    board_before = state_before.board.grid.copy()

    with patch.object(
        agent, "get_epsilon", return_value=0.5
    ):

        with patch.object(
            agent,
            "select_action",
            return_value=(999, 0, 0)
        ):

            with patch.object(
                agent,
                "learn",
                wraps=agent.learn
            ) as learn_mock:

                try:
                    trainer.train_once()

                except RuntimeError as error:
                    assert "动作执行失败" in str(error)

                else:
                    raise AssertionError(
                        "预期发生动作执行失败异常"
                    )

                # learn() 不应该被调用
                learn_mock.assert_not_called()

    # 环境不能发生状态提交
    assert environment.game_state is state_before

    np.testing.assert_array_equal(
        environment.game_state.board.grid,
        board_before
    )

    # 全局步数不能增加
    assert trainer.total_steps == 0

    print("失败动作已正确拦截")
    print("Agent 没有执行学习")
    print("环境状态未发生变化")
    print("Total Steps：", trainer.total_steps)

    print("测试三通过！")


def test_no_legal_actions_does_not_learn():
    """测试四：没有合法动作时不应该进行学习"""

    print("\n========== 测试四：空合法动作处理 ==========")

    environment = GameEnvironment(seed=45)
    agent = LinearQAgent()
    trainer = LinearQTrainer(environment, agent)

    # 人为填满棋盘
    environment.game_state.board.grid[:, :] = 1

    legal_actions = environment.get_legal_actions(
        environment.game_state
    )

    assert legal_actions == []

    with patch.object(
        agent,
        "learn",
        wraps=agent.learn
    ) as learn_mock:

        try:
            trainer.train_once()

        except RuntimeError as error:
            assert "当前没有合法动作" in str(error)

        else:
            raise AssertionError(
                "预期没有合法动作时抛出异常"
            )

        learn_mock.assert_not_called()

    assert trainer.total_steps == 0

    print("空合法动作正确拦截")
    print("Agent 未执行学习")
    print("Total Steps：", trainer.total_steps)

    print("测试四通过！")


if __name__ == "__main__":

    print("\n========== LinearQTrainer train_once 测试开始 ==========")

    test_normal_train_once()

    test_learning_result_structure()

    test_failed_interaction_does_not_learn()

    test_no_legal_actions_does_not_learn()

    print("\n========== 全部测试通过！ ==========")
