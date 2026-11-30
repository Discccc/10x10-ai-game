
import numpy as np
from unittest.mock import Mock, call

from agents.q_learning.linear_q_agent import LinearQAgent


def test_normal_td_target():
    """测试正常情况下的 TD Target 计算"""

    agent = LinearQAgent(gamma=0.9)

    next_state = object()

    next_legal_actions = [
        (0, 2, 3),
        (1, 4, 5),
        (2, 6, 7)
    ]

    # 模拟三个合法动作的 Q 值
    agent.get_q_value = Mock(
        side_effect=[30, 20, 10]
    )

    reward = 5

    td_target = agent.calculate_td_target(
        reward,
        next_state,
        next_legal_actions,
        False
    )

    # TD Target = 5 + 0.9 * 30 = 32
    assert np.isclose(td_target, 32.0)

    # 验证三个动作都被计算
    assert agent.get_q_value.call_args_list == [
        call(next_state, next_legal_actions[0]),
        call(next_state, next_legal_actions[1]),
        call(next_state, next_legal_actions[2])
    ]

    print("测试一：正常 TD Target 计算通过")


def test_negative_q_values():
    """测试所有下一状态 Q 值均为负数"""

    agent = LinearQAgent(gamma=0.9)

    next_state = object()

    next_legal_actions = [
        (0, 1, 1),
        (1, 2, 2),
        (2, 3, 3)
    ]

    agent.get_q_value = Mock(
        side_effect=[-5, -2, -8]
    )

    reward = 5

    td_target = agent.calculate_td_target(
        reward,
        next_state,
        next_legal_actions,
        False
    )

    # 最大 Q 值为 -2
    # TD Target = 5 + 0.9 * (-2) = 3.2
    assert np.isclose(td_target, 3.2)

    print("测试二：负 Q 值处理通过")


def test_terminal_state():
    """测试游戏结束时不计算未来价值"""

    agent = LinearQAgent(gamma=0.9)

    agent.get_q_value = Mock()

    reward = 10

    td_target = agent.calculate_td_target(
        reward,
        None,
        [],
        True
    )

    # 游戏结束，TD Target 直接等于 Reward
    assert td_target == reward

    # 不应该再调用 Q 值计算
    agent.get_q_value.assert_not_called()

    print("测试三：终止状态处理通过")


def test_single_legal_action():
    """测试下一状态只有一个合法动作"""

    agent = LinearQAgent(gamma=0.5)

    next_state = object()

    next_legal_actions = [
        (0, 4, 5)
    ]

    agent.get_q_value = Mock(
        return_value=4
    )

    reward = 2

    td_target = agent.calculate_td_target(
        reward,
        next_state,
        next_legal_actions,
        False
    )

    # TD Target = 2 + 0.5 * 4 = 4
    assert np.isclose(td_target, 4.0)

    agent.get_q_value.assert_called_once_with(
        next_state,
        next_legal_actions[0]
    )

    print("测试四：单个合法动作处理通过")


if __name__ == "__main__":

    print("\n========== TD Target 测试开始 ==========\n")

    test_normal_td_target()
    test_negative_q_values()
    test_terminal_state()
    test_single_legal_action()

    print("\n========== 全部测试通过！ ==========")
