
import copy
import numpy as np

from agents.q_learning.feature_extractor import FeatureExtractor
from game.state import GameState


def create_state(pieces):
    """创建测试用游戏状态"""
    state = GameState()
    state.available_pieces = pieces
    return state


def test_feature_shape_and_range():
    """测试一：返回类型、维度和数值范围"""

    state = create_state([
        [(0, 0), (0, 1)],
        None,
        None
    ])

    extractor = FeatureExtractor()
    features = extractor.extract_features(state, (0, 0, 0))

    assert isinstance(features, np.ndarray)
    assert features.shape == (6,)
    assert np.issubdtype(features.dtype, np.floating)
    assert np.isfinite(features).all()

    assert features[0] == 1.0
    assert np.all(features[1:] >= 0)
    assert np.all(features[1:] <= 1)

    np.testing.assert_allclose(
        features,
        [1.0, 2/6, 0.0, 0.02, 0.0, 0.0]
    )

    print("测试一：特征维度、类型和范围通过")


def test_cleared_lines():
    """测试二：同时消除一行和一列"""

    state = create_state([
        [(0, 0)],
        None,
        None
    ])

    # 构造即将同时完成的一行和一列
    state.board.grid[0, 1:] = 1
    state.board.grid[1:, 0] = 1

    extractor = FeatureExtractor()
    features = extractor.extract_features(state, (0, 0, 0))

    expected = [
        1.0,
        1/6,
        2/7,
        0.0,
        0.0,
        0.0
    ]

    np.testing.assert_allclose(features, expected)

    print("测试二：同时消除一行一列通过")


def test_near_full_lines():
    """测试三：接近填满的行列统计"""

    state = create_state([
        [(0, 0)],
        None,
        None
    ])

    # 构造一条占用8格的行
    state.board.grid[1, :8] = 1

    # 构造一条占用9格的列
    state.board.grid[:9, 2] = 1

    extractor = FeatureExtractor()
    features = extractor.extract_features(state, (0, 9, 9))

    expected = [
        1.0,
        1/6,
        0.0,
        0.17,
        0.1,
        0.1
    ]

    np.testing.assert_allclose(features, expected)

    print("测试三：接近填满的行列统计通过")


def test_original_state_unchanged():
    """测试四：特征提取不能修改原始游戏状态"""

    state = create_state([
        [(0, 0)],
        None,
        None
    ])

    state.board.grid[1, :8] = 1
    state.board.grid[:9, 2] = 1

    # 保存原始状态
    original_grid = state.board.grid.copy()
    original_pieces = copy.deepcopy(state.available_pieces)
    original_score = state.score
    original_game_over = state.game_over

    extractor = FeatureExtractor()

    features = extractor.extract_features(state, (0, 9, 9))

    # 检查原始状态是否发生变化
    assert np.array_equal(state.board.grid, original_grid)
    assert state.available_pieces == original_pieces
    assert state.score == original_score
    assert state.game_over == original_game_over

    print("测试四：原始 GameState 未被修改")


if __name__ == "__main__":
    test_feature_shape_and_range()
    test_cleared_lines()
    test_near_full_lines()
    test_original_state_unchanged()

    print("\n所有 FeatureExtractor 测试通过！")
