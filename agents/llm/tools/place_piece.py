from .schemas import PlacePieceArgs
from .base import BaseTool
from game.environment import GameEnvironment
from game.schemas import StepResult

class PlacePieceTool(BaseTool):
    name="place_piece"
    # The single-call contract is part of the tool definition, not only the
    # system prompt: vendors that ignore system instructions still read the
    # tool description, and it is the last place the constraint can be stated.
    description=(
        "在棋盘上放置当前这一个方块。"
        "每次响应必须且只能调用本工具一次："
        "不要返回零个调用，也不要返回两个或更多调用；"
        "禁止并行调用，禁止在一次响应中连续提交多个方块。"
        "提交后等待系统返回更新后的棋盘，再进行下一次决策。"
    )
    args_schema=PlacePieceArgs



    def __init__(self,env:GameEnvironment):
        self.environment=env


    def execute(self,validated_args:PlacePieceArgs)->StepResult:
        piece_index=validated_args.piece_index
        anchor_row=validated_args.anchor_row
        anchor_col=validated_args.anchor_col
        action= (piece_index,anchor_row,anchor_col)
        return self.environment.step(action)
