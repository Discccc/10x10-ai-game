"""Build an analysis from the same evaluations that select the snapshot action."""
from agents.q_learning.q_learning_controller import (
    NoLegalActions, SnapshotObservation, observe_snapshot_scores,
)
from game.environment import GameEnvironment
from api.schemas import QAnalysis, ScoredAction


class ScoreCollection:
    def __init__(self, weights):
        self.weights = tuple(float(value) for value in weights)
        self.actions = []
        self.keys = []

    def record(self, action, features, q_value):
        piece, row, col = action
        self.actions.append(ScoredAction(
            piece_index=piece, anchor_row=row, anchor_col=col, q_value=q_value, features=features,
            contributions=tuple(weight * value for weight, value in zip(self.weights, features, strict=True)),
        ))
        self.keys.append(action)

    def analysis(self, identity, state, observation, selected):
        if observation.failed or tuple(self.keys) != observation.legal_actions:
            return None
        counts = [0, 0, 0]
        for action in self.actions:
            counts[action.piece_index] += 1
        ranked = sorted(self.actions, key=lambda action: -action.q_value)
        occupied = sum(map(sum, state.board))
        return QAnalysis(
            **identity, state=state, occupied_cells=occupied, occupancy_ratio=occupied / 100,
            strategy="greedy", selected_action=selected, decision_duration_ms=None,
            feature_names=observation.feature_names, weights=self.weights, actions=self.actions,
            legal_count=len(self.actions), slot_counts=tuple(counts),
            q_min=ranked[-1].q_value if ranked else None, q_max=ranked[0].q_value if ranked else None,
            top5=[action.model_dump(include={"piece_index", "anchor_row", "anchor_col"})
                  for action in ranked[:5]],
        )


def evaluate_q_snapshot(controller, state, weights, identity):
    # Capture the pre-action view before calling the existing inference entry point.
    # Future model metadata belongs in the identity captured by the session, not in the scores.
    try:
        snapshot = GameEnvironment._snapshot_from_state(state)
        collection = ScoreCollection(weights)
    except Exception:
        snapshot, collection = None, None

    observation = SnapshotObservation(collection.record if collection else None)
    with observe_snapshot_scores(observation):
        try:
            action = controller.decide_from_snapshot(state, weights)
        except NoLegalActions:
            action = None

    analysis = None
    if snapshot is not None:
        try:
            analysis = collection.analysis(identity, snapshot, observation, action)
        except Exception:
            # A scoring error propagates above. Building the optional read model cannot replace the action.
            pass
    return action, analysis
