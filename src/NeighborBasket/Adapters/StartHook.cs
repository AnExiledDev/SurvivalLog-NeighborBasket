using ExiledToolkit.Game;
using GameCore.HotUpdate.Battle.Logic;

namespace NeighborBasket.Adapters;

/// <summary>
/// Counts the starts of play. AgentManager.StartBattle runs at every one: a load, a new game, a trip and the way home
/// all reach it through BattleLogicWorld.StartBattle, its only caller. Its first 14 bytes have no relative jump or call.
/// </summary>
internal static class StartHook
{
    /// <summary>How many times play has started. Only the main thread writes it.</summary>
    public static int Count { get; private set; }

    public static void Apply(PatchKit hooks)
    {
        hooks.Patch(typeof(StartHook), typeof(AgentManager), "StartBattle", postfix: nameof(AfterStart),
            consequence: "where items came from and which warnings were shown may carry over from the last save");
    }

    private static void AfterStart() => Count++;
}
