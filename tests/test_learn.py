
import numpy as np

from game.state import GameState
from agents.q_learning.linear_q_agent import LinearQAgent


def create_test_state():
    """创建一个包含三个方块的测试状态"""

    state = GameState()

    state.available_pieces = [
        [(0, 0)],
        [(0, 0), (0, 1)],
        [(0, 0), (1, 0)]
    ]

    return state


def show_learning_result(result):
    """展示一次完整学习的结果"""

    print("\n========== 本次学习过程 ==========")

    print("Features：", result["features"])
    print("Current Q：", result["current_q"])
    print("TD Target：", result["td_target"])
    print("TD Error：", result["td_error"])

    before = result["weights_before"]
    after = result["weights_after"]

    changes = after - before

    print("\n========== Weight 变化 ==========")

    print(
        f"{'特征名称':<20}"
        f"{'更新前':>12}"
        f"{'变化量':>12}"
        f"{'更新后':>12}"
    )

    print("-" * 56)

    for name, old, change, new in zip(
        LinearQAgent().feature_extractor.FEATURE_NAMES,
        before,
        changes,
        after
    ):
        print(
            f"{name:<20}"
            f"{old:>12.6f}"
            f"{change:>12.6f}"
            f"{new:>12.6f}"
        )

    print("-" * 56)


def test_normal_learning():
    """测试正常情况下的完整单步学习"""

    agent = LinearQAgent(
        learning_rate=0.01,
        gamma=0.9
    )

    initial_weights = np.array(
        [0.2, -0.8, 2.5, -1.2, 0.6, 0.7],
        dtype=float
    )

    agent.weights = initial_weights.copy()

    state = create_test_state()
    next_state = create_test_state()

    action = (0, 0, 0)

    next_legal_actions = [
        (0, 0, 0),
        (1, 0, 0)
    ]

    reward = 3.0
    done = False

    # 独立计算预期结果
    features = agent.feature_extractor.extract_features(
        state, action
    )

    expected_current_q = np.dot(
        initial_weights, features
    )

    next_q_values = []

    for next_action in next_legal_actions:

        next_features = agent.feature_extractor.extract_features(
            next_state, next_action
        )

        next_q = np.dot(
            initial_weights, next_features
        )

        next_q_values.append(next_q)

    expected_td_target = (
        reward + agent.gamma * max(next_q_values)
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

    # 执行真正的 learn()
    result = agent.learn(
        state,
        action,
        reward,
        next_state,
        next_legal_actions,
        done
    )

    # 验证返回的数据
    expected_keys = {
        "features",
        "current_q",
        "td_target",
        "td_error",
        "weights_before",
        "weights_after"
    }

    assert set(result.keys()) == expected_keys

    np.testing.assert_allclose(
        result["features"],
        features
    )

    assert np.isclose(
        result["current_q"],
        expected_current_q
    )

    assert np.isclose(
        result["td_target"],
        expected_td_target
    )

    assert np.isclose(
        result["td_error"],
        expected_td_error
    )

    # 验证更新前后的权重
    np.testing.assert_allclose(
        result["weights_before"],
        initial_weights
    )

    np.testing.assert_allclose(
        result["weights_after"],
        expected_weights
    )

    np.testing.assert_allclose(
        agent.weights,
        expected_weights
    )

    # 验证两个快照确实是独立数组
    assert isinstance(result["weights_after"], np.ndarray)

    assert not np.shares_memory(
        result["weights_before"], agent.weights
    )

    assert not np.shares_memory(
        result["weights_after"], agent.weights
    )

    show_learning_result(result)

    print("\n测试一：正常单步学习通过")


def test_terminal_learning():
    """测试游戏结束时的学习"""

    agent = LinearQAgent(
        learning_rate=0.01,
        gamma=0.9
    )

    agent.weights = np.zeros(6, dtype=float)

    initial_weights = agent.weights.copy()

    state = create_test_state()

    action = (0, 0, 0)

    reward = 7.0

    # 游戏结束，不需要下一状态和合法动作
    result = agent.learn(
        state,
        action,
        reward,
        None,
        [],
        True
    )

    expected_features = result["features"]

    expected_td_target = reward

    expected_current_q = 0.0

    expected_td_error = 7.0

    expected_weights = (
        initial_weights
        + agent.learning_rate
        * expected_td_error
        * expected_features
    )

    assert np.isclose(
        result["td_target"],
        expected_td_target
    )

    assert np.isclose(
        result["current_q"],
        expected_current_q
    )

    assert np.isclose(
        result["td_error"],
        expected_td_error
    )

    np.testing.assert_allclose(
        result["weights_after"],
        expected_weights
    )

    print("\n测试二：终止状态学习通过")


def test_weight_snapshots():
    """测试权重快照不会受到后续修改的影响"""

    agent = LinearQAgent()

    state = create_test_state()
    next_state = create_test_state()

    result = agent.learn(
        state,
        (0, 0, 0),
        3.0,
        next_state,
        [(0, 0, 0)],
        False
    )

    before_snapshot = result["weights_before"].copy()
    after_snapshot = result["weights_after"].copy()

    # 故意再次修改 Agent 权重
    agent.weights[0] += 100

    # 原来的学习记录不能跟着改变
    np.testing.assert_array_equal(
        result["weights_before"],
        before_snapshot
    )

    np.testing.assert_array_equal(
        result["weights_after"],
        after_snapshot
    )

    print("\n测试三：权重快照独立性通过")


def test_original_state_unchanged():
    """测试学习过程不会修改原始游戏状态"""

    agent = LinearQAgent()

    state = create_test_state()
    next_state = create_test_state()

    state_board_before = state.board.grid.copy()
    next_board_before = next_state.board.grid.copy()

    agent.learn(
        state,
        (0, 0, 0),
        3.0,
        next_state,
        [(0, 0, 0)],
        False
    )

    np.testing.assert_array_equal(
        state.board.grid,
        state_board_before
    )

    np.testing.assert_array_equal(
        next_state.board.grid,
        next_board_before
    )

    print("\n测试四：原始 GameState 未被修改")


def test_learning_changes_q_value():
    """测试权重更新后，当前动作的 Q 值发生变化"""

    agent = LinearQAgent(
        learning_rate=0.01,
        gamma=0.9
    )

    state = create_test_state()
    next_state = create_test_state()

    action = (0, 0, 0)

    # 更新之前的 Q 值
    q_before = agent.get_q_value(
        state, action
    )

    result = agent.learn(
        state,
        action,
        10.0,
        next_state,
        [(0, 0, 0)],
        False
    )

    # 更新之后重新计算 Q 值
    q_after = agent.get_q_value(
        state, action
    )

    # 当前 TD Error 为正，因此当前 Q 应当上升
    assert q_after > q_before

    # 验证记录中的旧 Q 值
    assert np.isclose(
        result["current_q"],
        q_before
    )

    print("\n测试五：权重更新对 Q 值的影响通过")
    print("更新前 Q：", q_before)
    print("更新后 Q：", q_after)


if __name__ == "__main__":

    print("\n========== Learn 单步学习测试开始 ==========")

    test_normal_learning()
    test_terminal_learning()
    test_weight_snapshots()
    test_original_state_unchanged()
    test_learning_changes_q_value()

    print("\n========== 全部测试通过！ ==========")
