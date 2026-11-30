
import numpy as np
import pytest

from agents.q_learning.linear_q_agent import LinearQAgent
from game.state import GameState


def show_weight_changes(
    test_name,
    agent,
    before_weights,
    features,
    td_error
):
    """展示一次权重更新的详细过程"""

    after_weights = agent.weights.copy()
    weight_changes = after_weights - before_weights

    print(f"\n{'=' * 65}")
    print(test_name)
    print("=" * 65)

    print(f"Learning Rate : {agent.learning_rate}")
    print(f"TD Error      : {td_error}")

    print("\n本次使用的 Feature：")
    print(features)

    print("\n权重变化明细：")

    print(
        f"{'特征名称':<20}"
        f"{'更新前':>12}"
        f"{'变化量':>12}"
        f"{'更新后':>12}"
    )

    print("-" * 56)

    feature_names = agent.feature_extractor.FEATURE_NAMES

    for name, old, change, new in zip(
        feature_names,
        before_weights,
        weight_changes,
        after_weights
    ):
        print(
            f"{name:<20}"
            f"{old:>12.6f}"
            f"{change:>12.6f}"
            f"{new:>12.6f}"
        )

    print("-" * 56)
    print("更新前 Weight：", before_weights)
    print("Weight 变化量：", weight_changes)
    print("更新后 Weight：", after_weights)


def test_positive_td_error():
    """测试正 TD Error"""

    agent = LinearQAgent(learning_rate=0.01)

    agent.weights = np.array(
        [0.2, -0.8, 2.5, -1.2, 0.6, 0.7],
        dtype=float
    )

    before_weights = agent.weights.copy()

    features = np.array(
        [1, 1, 0, 0.06, 0, 0],
        dtype=float
    )

    td_error = 5

    agent.update_weights(features, td_error)

    expected_weights = np.array(
        [0.25, -0.75, 2.5, -1.197, 0.6, 0.7],
        dtype=float
    )

    np.testing.assert_allclose(
        agent.weights,
        expected_weights
    )

    show_weight_changes(
        "测试一：正 TD Error",
        agent,
        before_weights,
        features,
        td_error
    )

    print("测试一通过！")


def test_negative_td_error():
    """测试负 TD Error"""

    agent = LinearQAgent(learning_rate=0.1)

    agent.weights = np.array(
        [1, 2, 3, 4, 5, 6],
        dtype=float
    )

    before_weights = agent.weights.copy()

    features = np.array(
        [1, 0.5, 0, 0.2, 0, 1],
        dtype=float
    )

    td_error = -2

    agent.update_weights(features, td_error)

    expected_weights = np.array(
        [0.8, 1.9, 3, 3.96, 5, 5.8],
        dtype=float
    )

    np.testing.assert_allclose(
        agent.weights,
        expected_weights
    )

    show_weight_changes(
        "测试二：负 TD Error",
        agent,
        before_weights,
        features,
        td_error
    )

    print("测试二通过！")


def test_zero_td_error():
    """测试 TD Error 为零"""

    agent = LinearQAgent(learning_rate=0.01)

    agent.weights = np.array(
        [0.2, -0.8, 2.5, -1.2, 0.6, 0.7],
        dtype=float
    )

    before_weights = agent.weights.copy()

    features = np.array(
        [1, 1, 0.5, 0.06, 0.2, 0.3],
        dtype=float
    )

    td_error = 0

    agent.update_weights(features, td_error)

    np.testing.assert_array_equal(
        agent.weights,
        before_weights
    )

    show_weight_changes(
        "测试三：零 TD Error",
        agent,
        before_weights,
        features,
        td_error
    )

    print("测试三通过！")


def test_zero_feature():
    """测试零特征对应的权重不发生变化"""

    agent = LinearQAgent(learning_rate=0.1)

    agent.weights = np.array(
        [1, 2, 3, 4, 5, 6],
        dtype=float
    )

    before_weights = agent.weights.copy()

    features = np.array(
        [1, 0, 0, 0.5, 0, 0],
        dtype=float
    )

    td_error = 2

    agent.update_weights(features, td_error)

    expected_weights = np.array(
        [1.2, 2, 3, 4.1, 5, 6],
        dtype=float
    )

    np.testing.assert_allclose(
        agent.weights,
        expected_weights
    )

    show_weight_changes(
        "测试四：零特征影响",
        agent,
        before_weights,
        features,
        td_error
    )

    print("测试四通过！")


def test_learn_updates_six_weights():
    agent = LinearQAgent(learning_rate=0.12, gamma=0.5)
    initial_weights = np.array([1, 6, 3, 100, 5, 6], dtype=float)
    agent.weights = initial_weights.copy()

    state = GameState(available_pieces=[[(0, 0)], None, None])
    next_state = GameState(available_pieces=[[(0, 0)], None, None])
    next_state.board.grid[0, 0] = 1

    result = agent.learn(state, (0, 0, 0), 2, next_state, [(0, 0, 1)], False)

    # 单格方块在空盘上的特征为 [1, 1/6, 0, 0.01, 0, 0]，Q 为 3。
    # 下一候选占两格，Q 为 4，目标值为 2 + 0.5 * 4 = 4。
    np.testing.assert_allclose(result["features"], [1, 1 / 6, 0, 0.01, 0, 0])
    assert agent.learning_rate == 0.12
    assert result["current_q"] == pytest.approx(3)
    assert result["td_target"] == pytest.approx(4)
    assert result["td_error"] == pytest.approx(1)
    expected_weights = [1.12, 6.02, 3, 100.0012, 5, 6]
    np.testing.assert_array_equal(result["weights_before"], initial_weights)
    np.testing.assert_allclose(result["weights_after"], expected_weights)
    np.testing.assert_allclose(agent.weights, expected_weights)


def test_learn_rejects_non_finite_candidate_without_changing_weights():
    agent = LinearQAgent(learning_rate=2)
    agent.weights = np.array([1, 6, 3, 100, 5, 6], dtype=float)
    original_weights = agent.weights
    before = original_weights.copy()
    state = GameState(available_pieces=[[(0, 0)], None, None])

    # 有限奖励和学习率构成溢出的候选，交由生产代码检查后拒绝。
    with np.errstate(over="ignore", invalid="ignore"):
        with pytest.raises(FloatingPointError, match="权重出现异常"):
            agent.learn(state, (0, 0, 0), 1e308, state, [], True)

    assert agent.weights is original_weights
    np.testing.assert_array_equal(agent.weights, before)


if __name__ == "__main__":

    print("\n========== Weight Update 可视化测试开始 ==========")

    test_positive_td_error()
    test_negative_td_error()
    test_zero_td_error()
    test_zero_feature()
    test_learn_updates_six_weights()
    test_learn_rejects_non_finite_candidate_without_changing_weights()

    print("\n========== 全部测试通过！ ==========")
