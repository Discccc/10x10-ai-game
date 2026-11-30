
from .llm_client import LLMClient
from .tools.place_piece import PlacePieceTool
from game.environment import GameEnvironment
from .observation import format_observation
from .prompts import build_messages
import json
from game.schemas import StepResult
from time import perf_counter



class LLMAgent:

    def __init__(
        self,
        llmclient: LLMClient,
        env: GameEnvironment,
        *, observer=None,
    ):
        self.llmclient = llmclient
        self.placepiecetool = PlacePieceTool(env)
        self.env = env
        self._observer = observer

    def _observe(self, kind, attempt, *data, duration_ms=None):
        if self._observer is not None:
            try:
                self._observer(kind, attempt, data, duration_ms)
            except Exception:
                # An optional observer cannot change the Agent's decision or retry policy.
                pass

    def _request_action(self, error_feedback: str | None = None, *, attempt=1):

        #构建Observation
        snapshot = self.env.get_state_snapshot()
        observation = format_observation(snapshot)
        self._observe("observation", attempt, snapshot, observation)
        messages = build_messages(observation, error_feedback)
        tools = []
        tools.append(self.placepiecetool.build_openai_tool_definition())

        self._observe("model_request_started", attempt, self.llmclient, messages, tools, snapshot, observation)
        started = perf_counter() if self._observer is not None else None
        try:
            response = self.llmclient.chat(
                messages=messages,
                tools=tools,
                tool_choice="auto"
            )
        except BaseException:
            if started is not None:
                self._observe("model_request_failed", attempt, duration_ms=(perf_counter() - started) * 1000)
            raise
        if started is not None:
            self._observe("model_response", attempt, response, duration_ms=(perf_counter() - started) * 1000)

        try:
            choice = response.choices[0]
            self._observe("tool_calls", attempt, choice)

            if choice.finish_reason != "tool_calls":
                raise RuntimeError("模型未返回工具调用")

            tool_calls = choice.message.tool_calls

            if tool_calls is None or len(tool_calls) != 1:
                raise RuntimeError("本次决策需要恰好一个工具调用")

            tool_call = tool_calls[0]

            tool_name = tool_call.function.name
            arguments = tool_call.function.arguments

            if tool_name != "place_piece":
                raise RuntimeError("该工具不存在")
        except Exception:
            self._observe("validation", attempt, "tool_selection", None, "invalid_tool_selection", False)
            raise
        self._observe("validation", attempt, "tool_selection", None, None, False)

        try:
            tool_args = json.loads(arguments)
        except (ValueError, TypeError, RecursionError):
            self._observe("validation", attempt, "json_parse", None, "invalid_tool_json", False)
            raise
        self._observe("validation", attempt, "json_parse", None, None, False)
        try:
            validated_args = self.placepiecetool.validate_args(tool_args)
        except Exception:
            self._observe("validation", attempt, "argument_schema", None, "invalid_tool_arguments", False)
            raise
        self._observe("validation", attempt, "argument_schema",
                      (validated_args.piece_index, validated_args.anchor_row, validated_args.anchor_col), None, False)


        return  validated_args







    def decide(self):
        snapshot = self.env.get_state_snapshot()

        if snapshot.game_over:
            raise RuntimeError("游戏已经结束")

        max_attempts = 3

        retryable_error_codes = {
            "invalid_position",
            "invalid_piece_index"
        }

        retry_feedback = None

        for attempt in range(1, max_attempts + 1):

            if retry_feedback is not None:
                self._observe("retry_started", attempt, attempt - 1, error.code)
            validated_args = self._request_action(retry_feedback, attempt=attempt)
            action=(
                validated_args.piece_index,
                validated_args.anchor_row,
                validated_args.anchor_col
            )
            error=self.env.validate_action(action)
            code = error.code if error is not None else None
            self._observe("validation", attempt, "game_rules", action, code,
                          code in retryable_error_codes and attempt < max_attempts)

            if error is None:
                break

            if error.code not in retryable_error_codes:
                break

            retry_feedback = (
                f"上一次放置 action：{validated_args.model_dump()}\n\n"
                f"错误代码：{error.code}\n"
                f"错误原因：{error.message}"
            )

        return validated_args,error


    def execute(self,validated_args):
        return self.placepiecetool.execute(validated_args)






    def run_game(self,on_step=None):
        # 保存整局游戏的执行结果：
        # 包含所有成功的 StepResult，以及至多一个最终失败的 StepResult
        step_results = []


        # 获取游戏初始状态，用于判断整局游戏是否结束
        snapshot = self.env.get_state_snapshot()

        # 外层循环：负责持续运行整局游戏，直到游戏自然结束或 Agent 提前终止
        while snapshot.game_over is False:

            results=self.play_step()
            step_result=results["result"]
            step_results.append(step_result)

            if on_step is not None:
                on_step(
                    {
                        "action":results["action"],
                        "result":step_result.model_dump()
                    }
                )

            if step_result.success:
                # 当前落子成功，更新游戏状态，进入下一次落子任务
                snapshot = step_result.state
            else:
                # 当前落子任务最终失败：
                # 可能是三次尝试全部失败，也可能遇到了不可重试错误
                # 停止整局 Agent 运行，保留此前成绩和最后一次失败信息
                break

        # 返回整局游戏的执行记录
        return step_results


    def play_step(self):
        validated_args,error=self.decide()

        if error is not None:
            result= StepResult(
                success=False,
                error=error,
                score_gained=0,
                cleared_rows=[],
                cleared_cols=[],
                batch_refreshed=False,
                state=self.env.get_state_snapshot()
            )
        else:
            result= self.execute(validated_args)

        return{
            "action":validated_args.model_dump(),
            "result":result
        }