
import os
from dotenv import load_dotenv

# 先加载环境变量，再导入 LLMClient
load_dotenv()

from agents.llm.llm_client import LLMClient
from agents.llm.llm_agent import LLMAgent
from game.environment import GameEnvironment


def print_board(board):
    """打印棋盘"""
    for row in board:
        print(" ".join("■" if cell else "□" for cell in row))


def main():

    # 1. 检查环境变量
    api_key = os.getenv("DEEPSEEK_API_KEY")
    base_url = os.getenv("BASE_URL")

    if not api_key:
        raise ValueError("未读取到 DEEPSEEK_API_KEY")

    if not base_url:
        raise ValueError("未读取到 BASE_URL")

    print("API Key 读取成功：", bool(api_key))
    print("Base URL：", base_url)

    # 2. 初始化游戏环境
    env = GameEnvironment(seed=42)

    before = env.get_state_snapshot()

    print("\n========== 初始棋盘 ==========")
    print_board(before.board)
    print("当前分数：", before.score)

    # 3. 初始化 LLMClient
    llm_client = LLMClient(
        api_key=api_key,
        base_url=base_url,
        model="deepseek-flash",
        timeout=120
    )

    # 4. 初始化 LLMAgent
    agent = LLMAgent(
        llmclient=llm_client,
        env=env
    )

    # 5. 执行一次完整决策
    print("\n========== 开始 Agent 决策 ==========")

    result = agent.decide()

    # 6. 检查执行结果
    after = env.get_state_snapshot()

    print("\n========== Agent 执行结果 ==========")

    print("返回类型：", type(result).__name__)
    print("执行成功：", result.success)
    print("错误信息：", result.error)
    print("本次得分：", result.score_gained)
    print("消除行：", result.cleared_rows)
    print("消除列：", result.cleared_cols)
    print("是否刷新批次：", result.batch_refreshed)

    # 7. 检查棋盘变化
    print("\n========== 最终棋盘 ==========")
    print_board(after.board)

    print("初始分数：", before.score)
    print("最终分数：", after.score)

    # 8. 验收
    assert result.success is True, (
        f"游戏环境拒绝了模型动作：{result.error}"
    )

    assert before.board != after.board, (
        "动作执行成功，但棋盘没有发生预期变化"
    )

    print("\n✅ LLMAgent 真实集成测试通过！")


if __name__ == "__main__":
    main()
