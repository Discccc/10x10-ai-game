
import numpy as np
from unittest.mock import patch

from game.environment import GameEnvironment
from agents.q_learning.linear_q_agent import LinearQAgent
from agents.q_learning.linear_q_trainer import LinearQTrainer


def choose_first_action(state, legal_actions, epsilon):
    """固定选择第一个合法动作，保证测试可重复"""
    assert legal_actions
    return legal_actions[0]


def print_weight_changes(names, before, after):
    """打印 Weight 变化明细"""

    print("\n========== Weight 变化明细 ==========")

    print(
        f"{'特征名称':<20}"
        f"{'更新前':>12}"
        f"{'变化量':>12}"
        f"{'更新后':>12}"
    )

    print("-" * 56)

    for name, old, new in zip(names, before, after):
        print(
            f"{name:<20}"
            f"{old:>12.6f}"
            f"{new-old:>12.6f}"
            f"{new:>12.6f}"
        )

    print("-" * 56)


def test_complete_episode():
    """测试一：真实环境完成一整局训练"""

    print("\n========== 测试一：完整单局训练 ==========")

    environment = GameEnvironment(seed=42)

    agent = LinearQAgent(
        learning_rate=0.01,
        gamma=0.9
    )

    # 设置非零初始权重，方便观察训练过程
    initial_weights = np.array(
        [0.2, -0.8, 2.5, -1.2, 0.6, 0.7],
        dtype=float
    )

    agent.weights = initial_weights.copy()

    trainer = LinearQTrainer(environment, agent)

    # 保存原始方法，供测试包装使用
    original_train_once = trainer.train_once

    step_records = []

    def tracked_train_once():
        """记录每一步的真实训练结果"""

        # 测试保护，避免意外的无限循环
        if len(step_records) >= 1000:
            raise AssertionError("单局训练超过 1000 步，疑似循环异常")

        result = original_train_once()

        learning_result = result["learning_result"]

        step_records.append({
            "reward": result["reward"],
            "epsilon": result["epsilon"],
            "td_error": learning_result["td_error"],
            "done": result["done"],
            "weights_before": learning_result["weights_before"].copy(),
            "weights_after": learning_result["weights_after"].copy()
        })

        return result

    # 控制动作选择，但保留真实环境和真实学习算法
    with patch.object(
        environment,
        "reset",
        wraps=environment.reset
    ) as reset_mock:

        with patch.object(
            agent,
            "select_action",
            side_effect=choose_first_action
        ):

            with patch.object(
                agent,
                "learn",
                wraps=agent.learn
            ) as learn_mock:

                with patch.object(
                    trainer,
                    "train_once",
                    side_effect=tracked_train_once
                ):

                    episode_result = trainer.train_episode()

    # ------------------------------------------------
    # 1. 验证环境重置
    # ------------------------------------------------

    reset_mock.assert_called_once_with()

    # ------------------------------------------------
    # 2. 验证游戏确实结束
    # ------------------------------------------------

    assert environment.game_state.game_over is True

    assert episode_result["episode_steps"] > 0

    assert step_records[-1]["done"] is True

    # 最后一步之前不能提前结束
    assert all(
        not record["done"]
        for record in step_records[:-1]
    )

    # ------------------------------------------------
    # 3. 验证步数统计
    # ------------------------------------------------

    assert episode_result["episode_steps"] == len(step_records)

    assert episode_result["total_steps"] == trainer.total_steps

    # 初始 total_steps 为 0，因此全局步数应该等于本局步数
    assert trainer.total_steps == episode_result["episode_steps"]

    assert trainer.total_episodes == 1

    assert episode_result["episode"] == 1

    # ------------------------------------------------
    # 4. 验证奖励与最终分数
    # ------------------------------------------------

    expected_reward = sum(
        record["reward"]
        for record in step_records
    )

    assert episode_result["episode_reward"] == expected_reward

    assert episode_result["final_score"] == environment.game_state.score

    # 当前奖励设计下，累计奖励应该等于游戏最终分数
    assert episode_result["episode_reward"] == episode_result["final_score"]

    # ------------------------------------------------
    # 5. 验证每一步都执行了真实学习
    # ------------------------------------------------

    assert learn_mock.call_count == episode_result["episode_steps"]

    # ------------------------------------------------
    # 6. 验证 Weight 快照
    # ------------------------------------------------

    np.testing.assert_allclose(
        agent.weights,
        step_records[-1]["weights_after"]
    )

    # ------------------------------------------------
    # 7. 打印每一步训练过程
    # ------------------------------------------------

    print("\n========== 每一步训练记录 ==========")

    print(
        f"{'Step':<8}"
        f"{'Reward':<12}"
        f"{'Epsilon':<14}"
        f"{'TD Error':<16}"
        f"{'Done':<8}"
    )

    print("-" * 58)

    for index, record in enumerate(step_records, start=1):

        print(
            f"{index:<8}"
            f"{record['reward']:<12}"
            f"{record['epsilon']:<14.6f}"
            f"{record['td_error']:<16.6f}"
            f"{str(record['done']):<8}"
        )

    print("-" * 58)

    # ------------------------------------------------
    # 8. 打印单局总结
    # ------------------------------------------------

    print("\n========== Episode 训练总结 ==========")

    print("Episode：", episode_result["episode"])
    print("Episode Steps：", episode_result["episode_steps"])
    print("Episode Reward：", episode_result["episode_reward"])
    print("Final Score：", episode_result["final_score"])
    print("Total Steps：", episode_result["total_steps"])
    print("Total Episodes：", trainer.total_episodes)

    # 打印最终权重
    print_weight_changes(
        agent.feature_extractor.FEATURE_NAMES,
        initial_weights,
        agent.weights
    )

    print("测试一通过！")


def test_multiple_episodes_preserve_weights():
    """测试二：多局训练时 Weight 和全局步数持续保留"""

    print("\n========== 测试二：多局连续训练 ==========")

    environment = GameEnvironment(seed=43)

    agent = LinearQAgent(
        learning_rate=0.01,
        gamma=0.9
    )

    initial_weights = np.array(
        [0.3, -0.5, 1.5, -0.8, 0.4, 0.6],
        dtype=float
    )

    agent.weights = initial_weights.copy()

    trainer = LinearQTrainer(environment, agent)

    original_agent = trainer.agent

    first_episode_weights = None
    second_episode_first_weights = []

    original_learn = agent.learn

    def capture_second_episode_weights(*args, **kwargs):
        """记录第二局第一次学习之前的 Weight"""

        if not second_episode_first_weights:
            second_episode_first_weights.append(
                agent.weights.copy()
            )

        return original_learn(*args, **kwargs)

    with patch.object(
        agent,
        "select_action",
        side_effect=choose_first_action
    ):

        with patch.object(
            environment,
            "reset",
            wraps=environment.reset
        ) as reset_mock:

            # 第一局
            result_1 = trainer.train_episode()

            first_episode_weights = agent.weights.copy()

            first_total_steps = trainer.total_steps

            # 第二局
            with patch.object(
                agent,
                "learn",
                side_effect=capture_second_episode_weights
            ) as learn_mock:

                result_2 = trainer.train_episode()

    # ------------------------------------------------
    # 1. 验证完成了两局
    # ------------------------------------------------

    assert result_1["episode"] == 1
    assert result_2["episode"] == 2

    assert trainer.total_episodes == 2

    reset_mock.assert_called_with()

    assert reset_mock.call_count == 2

    # ------------------------------------------------
    # 2. 验证全局步数持续累计
    # ------------------------------------------------

    assert result_2["total_steps"] == (
        first_total_steps + result_2["episode_steps"]
    )

    assert trainer.total_steps == result_2["total_steps"]

    # ------------------------------------------------
    # 3. 验证第二局没有重置 Weight
    # ------------------------------------------------

    assert trainer.agent is original_agent

    assert len(second_episode_first_weights) == 1

    np.testing.assert_allclose(
        second_episode_first_weights[0],
        first_episode_weights
    )

    # 第二局确实执行了学习
    assert learn_mock.call_count == result_2["episode_steps"]

    # ------------------------------------------------
    # 4. 验证第二局正常结束
    # ------------------------------------------------

    assert environment.game_state.game_over is True

    assert result_2["final_score"] == environment.game_state.score

    # ------------------------------------------------
    # 5. 打印结果
    # ------------------------------------------------

    print("\n第一局结果：")

    print("Episode Steps：", result_1["episode_steps"])
    print("Episode Reward：", result_1["episode_reward"])
    print("Final Score：", result_1["final_score"])
    print("Total Steps：", result_1["total_steps"])

    print("\n第二局结果：")

    print("Episode Steps：", result_2["episode_steps"])
    print("Episode Reward：", result_2["episode_reward"])
    print("Final Score：", result_2["final_score"])
    print("Total Steps：", result_2["total_steps"])

    print("\nWeight 继承验证：")

    print("第一局结束 Weight：")
    print(first_episode_weights)

    print("\n第二局第一次学习前 Weight：")
    print(second_episode_first_weights[0])

    np.testing.assert_allclose(
        first_episode_weights,
        second_episode_first_weights[0]
    )

    print("\n第二局最终 Weight：")
    print(agent.weights)

    print("\n测试二通过！")


def test_failed_episode_not_counted():
    """测试三：训练中途失败时不统计为完成的一局"""

    print("\n========== 测试三：异常中断处理 ==========")

    environment = GameEnvironment(seed=44)
    agent = LinearQAgent()
    trainer = LinearQTrainer(environment, agent)

    with patch.object(
        trainer,
        "train_once",
        side_effect=RuntimeError("模拟训练中断")
    ):

        try:
            trainer.train_episode()

        except RuntimeError as error:
            assert "模拟训练中断" in str(error)

        else:
            raise AssertionError("预期训练过程中发生异常")

    # 未完成的一局不能计入已完成局数
    assert trainer.total_episodes == 0

    # 也没有成功执行任何训练步
    assert trainer.total_steps == 0

    print("训练异常已正确传播")
    print("Total Episodes：", trainer.total_episodes)
    print("Total Steps：", trainer.total_steps)

    print("测试三通过！")


if __name__ == "__main__":

    print("\n========== LinearQTrainer Episode 测试开始 ==========")

    test_complete_episode()

    test_multiple_episodes_preserve_weights()

    test_failed_episode_not_counted()

    print("\n========== 全部测试通过！ ==========")
