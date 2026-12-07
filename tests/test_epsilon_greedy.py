
import numpy as np
from unittest.mock import patch, Mock

from agents.q_learning.linear_q_agent import LinearQAgent


def test_epsilon_decay():
    """测试指数衰减计算"""

    agent = LinearQAgent()

    test_cases = [
        (0, 1.0),
        (2500, 0.4728708),
        (5000, 0.2236068),
        (7500, 0.1057371),
        (10000, 0.05),
        (15000, 0.05)
    ]

    for total_steps, expected in test_cases:
        actual = agent.get_epsilon(total_steps)

        assert np.isclose(actual, expected, atol=1e-6), (
            f"步数 {total_steps} 错误："
            f"预期 {expected}，实际 {actual}"
        )

    print("测试一：Epsilon 指数衰减通过")


def test_exploration():
    """测试探索分支"""

    agent = LinearQAgent()

    state = object()

    legal_actions = [
        (0, 2, 3),
        (1, 4, 5),
        (2, 6, 7)
    ]

    agent.get_greedy_action = Mock()

    # 固定第一次随机数，使其进入探索分支
    # 固定第二次随机索引为 2
    with patch(
        "agents.q_learning.linear_q_agent.np.random.random",
        return_value=0.1
    ), patch(
        "agents.q_learning.linear_q_agent.np.random.randint",
        return_value=2
    ):

        action = agent.select_action(
            state,
            legal_actions,
            0.3
        )

    assert action == legal_actions[2]

    # 探索时不应该调用贪心策略
    agent.get_greedy_action.assert_not_called()

    print("测试二：探索分支通过")


def test_exploitation():
    """测试利用分支"""

    agent = LinearQAgent()

    state = object()

    legal_actions = [
        (0, 2, 3),
        (1, 4, 5),
        (2, 6, 7)
    ]

    best_action = legal_actions[1]

    agent.get_greedy_action = Mock(
        return_value=best_action
    )

    # 固定随机数，使其进入利用分支
    with patch(
        "agents.q_learning.linear_q_agent.np.random.random",
        return_value=0.8
    ):

        action = agent.select_action(
            state,
            legal_actions,
            0.3
        )

    assert action == best_action

    agent.get_greedy_action.assert_called_once_with(
        state,
        legal_actions
    )

    print("测试三：利用分支通过")


def test_epsilon_boundaries():
    """测试 Epsilon 的两个边界"""

    agent = LinearQAgent()

    legal_actions = [
        (0, 2, 3),
        (1, 4, 5)
    ]

    state = object()

    # epsilon = 1.0：始终探索
    agent.get_greedy_action = Mock()

    with patch(
        "agents.q_learning.linear_q_agent.np.random.random",
        return_value=0.5
    ), patch(
        "agents.q_learning.linear_q_agent.np.random.randint",
        return_value=0
    ):

        action = agent.select_action(
            state,
            legal_actions,
            1.0
        )

    assert action == legal_actions[0]
    agent.get_greedy_action.assert_not_called()

    # epsilon = 0.0：始终利用
    best_action = legal_actions[1]

    agent.get_greedy_action = Mock(
        return_value=best_action
    )

    with patch(
        "agents.q_learning.linear_q_agent.np.random.random",
        return_value=0.0
    ):

        action = agent.select_action(
            state,
            legal_actions,
            0.0
        )

    assert action == best_action
    agent.get_greedy_action.assert_called_once()

    print("测试四：Epsilon 边界行为通过")


def test_empty_legal_actions():
    """测试没有合法动作"""

    agent = LinearQAgent()

    action = agent.select_action(
        object(),
        [],
        0.3
    )

    assert action is None

    print("测试五：空合法动作处理通过")


def test_exploration_probability():
    """统计验证探索概率"""

    agent = LinearQAgent()

    state = object()

    legal_actions = [
        (0, 2, 3),
        (1, 4, 5),
        (2, 6, 7)
    ]

    epsilon = 0.3
    total_trials = 10000

    # 利用分支会调用该方法
    agent.get_greedy_action = Mock(
        return_value=legal_actions[0]
    )

    # 固定随机种子，保证测试可复现
    old_random_state = np.random.get_state()
    np.random.seed(42)

    try:
        for _ in range(total_trials):
            agent.select_action(
                state,
                legal_actions,
                epsilon
            )
    finally:
        np.random.set_state(old_random_state)

    exploitation_count = (
        agent.get_greedy_action.call_count
    )

    exploration_count = (
        total_trials - exploitation_count
    )

    actual_exploration_rate = (
        exploration_count / total_trials
    )

    print("探索次数：", exploration_count)
    print("利用次数：", exploitation_count)
    print("实际探索比例：", actual_exploration_rate)
    print("理论探索比例：", epsilon)

    # 允许 2 个百分点的统计误差
    assert abs(
        actual_exploration_rate - epsilon
    ) < 0.02

    print("测试六：探索概率统计通过")


if __name__ == "__main__":

    print("\n========== Epsilon-Greedy 测试开始 ==========\n")

    test_epsilon_decay()
    test_exploration()
    test_exploitation()
    test_epsilon_boundaries()
    test_empty_legal_actions()
    test_exploration_probability()

    print("\n========== 全部测试通过！ ==========")
