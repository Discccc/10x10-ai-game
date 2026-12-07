
import numpy as np

from agents.q_learning.linear_q_agent import LinearQAgent


def test_positive_td_error():
    """测试正误差"""

    agent = LinearQAgent()

    current_q = 20
    td_target = 32

    td_error = agent.calculate_td_error(
        current_q, td_target
    )

    assert np.isclose(td_error, 12)

    print("测试一：正 TD Error 通过")


def test_negative_td_error():
    """测试负误差"""

    agent = LinearQAgent()

    current_q = 40
    td_target = 28

    td_error = agent.calculate_td_error(
        current_q, td_target
    )

    assert np.isclose(td_error, -12)

    print("测试二：负 TD Error 通过")


def test_zero_td_error():
    """测试零误差"""

    agent = LinearQAgent()

    current_q = 20
    td_target = 20

    td_error = agent.calculate_td_error(
        current_q, td_target
    )

    assert np.isclose(td_error, 0)

    print("测试三：零 TD Error 通过")


def test_float_td_error():
    """测试浮点数计算"""

    agent = LinearQAgent()

    current_q = 10.5
    td_target = 12.5

    td_error = agent.calculate_td_error(
        current_q, td_target
    )

    assert np.isclose(td_error, 2.0)

    print("测试四：浮点数计算通过")



if __name__ == "__main__":

    print("\n========== TD Error 测试开始 ==========\n")

    test_positive_td_error()
    test_negative_td_error()
    test_zero_td_error()
    test_float_td_error()

    print("\n========== 全部测试通过！ ==========")
