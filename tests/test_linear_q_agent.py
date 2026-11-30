
import copy
import numpy as np
from unittest.mock import patch

from game.environment import GameEnvironment
from agents.q_learning.linear_q_agent import LinearQAgent


def create_test_environment():
    """创建可复现的测试环境"""
    env = GameEnvironment(seed=42)
    state = env.game_state

    legal_actions = env.get_legal_actions(state)

    assert len(legal_actions) > 0, "当前状态没有合法动作"

    return env, state, legal_actions


# ==================== M1：Q-value 测试 ====================

def test_weight_initialization():
    """测试一：权重初始化"""

    agent = LinearQAgent()

    expected_size = len(agent.feature_extractor.FEATURE_NAMES)

    assert isinstance(agent.weights, np.ndarray)
    assert agent.weights.shape == (expected_size,)
    assert np.issubdtype(agent.weights.dtype, np.floating)

    np.testing.assert_array_equal(
        agent.weights,
        np.zeros(expected_size)
    )

    print("测试一：权重初始化通过")


def test_q_value_with_zero_weights():
    """测试二：零权重下 Q 值应为 0"""

    env, state, legal_actions = create_test_environment()
    agent = LinearQAgent()

    action = legal_actions[0]

    q_value = agent.get_q_value(state, action)

    assert np.isscalar(q_value)
    assert np.isfinite(q_value)
    assert q_value == 0.0

    print("测试二：零权重 Q 值计算通过")


def test_q_value_dot_product():
    """测试三：验证 Q 值点积计算"""

    env, state, legal_actions = create_test_environment()
    agent = LinearQAgent()

    action = legal_actions[0]

    agent.weights = np.array(
        [0.2, -0.8, 2.5, -1.2, 0.6, 0.7],
        dtype=float
    )

    features = agent.feature_extractor.extract_features(
        state, action
    )

    expected_q = sum(
        weight * feature
        for weight, feature in zip(agent.weights, features)
    )

    actual_q = agent.get_q_value(state, action)

    assert np.isclose(actual_q, expected_q)

    print("测试三：Q 值点积计算通过")
    print("特征向量：", features)
    print("权重向量：", agent.weights)
    print("计算得到的 Q 值：", actual_q)


def test_weight_changes_q_value():
    """测试四：权重变化是否影响 Q 值"""

    env, state, legal_actions = create_test_environment()
    agent = LinearQAgent()

    action = legal_actions[0]

    q1 = agent.get_q_value(state, action)

    agent.weights[0] = 2.5

    q2 = agent.get_q_value(state, action)

    assert q1 == 0.0
    assert np.isclose(q2, 2.5)

    print("测试四：权重变化对 Q 值的影响通过")


def test_original_state_unchanged():
    """测试五：计算 Q 值不能修改原始游戏状态"""

    env, state, legal_actions = create_test_environment()
    agent = LinearQAgent()

    action = legal_actions[0]

    original_grid = state.board.grid.copy()
    original_pieces = copy.deepcopy(state.available_pieces)
    original_score = state.score
    original_game_over = state.game_over

    q_value = agent.get_q_value(state, action)

    assert np.isfinite(q_value)

    np.testing.assert_array_equal(
        state.board.grid,
        original_grid
    )

    assert state.available_pieces == original_pieces
    assert state.score == original_score
    assert state.game_over == original_game_over

    print("测试五：原始 GameState 未被修改")


# ==================== M2：Greedy Action Selection 测试 ====================

def test_greedy_selects_highest_q():
    """测试六：选择 Q 值最大的动作"""

    agent = LinearQAgent()

    legal_actions = [
        (0, 2, 3),
        (1, 4, 5),
        (2, 6, 7)
    ]

    with patch.object(
        agent,
        "get_q_value",
        side_effect=[0.5, 1.2, 0.8]
    ):
        selected = agent.get_greedy_action(
            None, legal_actions
        )

    assert selected == (1, 4, 5)

    print("测试六：贪心策略选择最大 Q 值动作通过")


def test_greedy_equal_q_values():
    """测试七：Q 值相同时选择第一个动作"""

    agent = LinearQAgent()

    legal_actions = [
        (0, 2, 3),
        (1, 4, 5),
        (2, 6, 7)
    ]

    with patch.object(
        agent,
        "get_q_value",
        side_effect=[0.5, 0.5, 0.5]
    ):
        selected = agent.get_greedy_action(
            None, legal_actions
        )

    assert selected == legal_actions[0]

    print("测试七：相同 Q 值处理通过")


def test_greedy_empty_actions():
    """测试八：没有合法动作时返回 None"""

    agent = LinearQAgent()

    selected = agent.get_greedy_action(None, [])

    assert selected is None

    print("测试八：空合法动作列表处理通过")


# ==================== 测试入口 ====================

if __name__ == "__main__":

    print("\n========== LinearQAgent 测试开始 ==========\n")

    test_weight_initialization()
    test_q_value_with_zero_weights()
    test_q_value_dot_product()
    test_weight_changes_q_value()
    test_original_state_unchanged()

    print("\n========== Greedy Action Selection 测试开始 ==========\n")

    test_greedy_selects_highest_q()
    test_greedy_equal_q_values()
    test_greedy_empty_actions()

    print("\n========== 全部测试通过！ ==========")
