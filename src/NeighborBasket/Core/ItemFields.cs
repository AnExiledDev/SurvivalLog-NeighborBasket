using System;

namespace NeighborBasket.Core;

/// <summary>Where each field the station reads straight from memory sits, in bytes from the start of the object.</summary>
public sealed record ItemOffsets(
    int InstanceId,
    int AgentConfigId,
    int OwnerId,
    int ConfigId,
    int Count,
    int Size,
    int Pos,
    int UseTimes,
    int MaxUseTimes,
    int InstanceWeight);

/// <summary>
/// The names of the fields the station reads straight from memory. A field the game renamed lists its new name first,
/// then the old one, so one build finds it on either game version.
/// </summary>
public static class ItemFields
{
    // On BaseEntity, which every agent and item stack is built on.
    public static readonly string[] InstanceId = { "<InstanceId>k__BackingField" };

    // On BaseAgent, which every piece of furniture is built on.
    public static readonly string[] AgentConfigId = { "<AgentConfigId>k__BackingField" };

    // On ItemData. Since Survival Log 1.2 OwnerId is a written-out property over a plain field, _ownerId.
    public static readonly string[] OwnerId = { "_ownerId", "<OwnerId>k__BackingField" };
    public static readonly string[] ConfigId = { "<ItemConfigId>k__BackingField" };
    public static readonly string[] Count = { "<ItemCount>k__BackingField" };
    public static readonly string[] Size = { "<ItemSize>k__BackingField" };
    public static readonly string[] Pos = { "<BagPos>k__BackingField" };
    public static readonly string[] UseTimes = { "<UseTimes>k__BackingField" };
    public static readonly string[] MaxUseTimes = { "<MaxUseTimes>k__BackingField" };
    public static readonly string[] InstanceWeight = { "<InstanceWeight>k__BackingField" };

    /// <summary>
    /// Every offset, or null when any field is missing. Each lookup gives a field's offset in its class, or -1 when the
    /// class has no field by that name. An offset of 0 would point at the object header, so it counts as missing too.
    /// </summary>
    public static ItemOffsets? Find(Func<string, int> entityField, Func<string, int> agentField, Func<string, int> itemField)
    {
        var offsets = new ItemOffsets(
            First(entityField, InstanceId),
            First(agentField, AgentConfigId),
            First(itemField, OwnerId),
            First(itemField, ConfigId),
            First(itemField, Count),
            First(itemField, Size),
            First(itemField, Pos),
            First(itemField, UseTimes),
            First(itemField, MaxUseTimes),
            First(itemField, InstanceWeight));

        var isComplete = offsets.InstanceId > 0 && offsets.AgentConfigId > 0 && offsets.OwnerId > 0 && offsets.ConfigId > 0 && offsets.Count > 0
            && offsets.Size > 0 && offsets.Pos > 0 && offsets.UseTimes > 0 && offsets.MaxUseTimes > 0 && offsets.InstanceWeight > 0;

        return isComplete ? offsets : null;
    }

    private static int First(Func<string, int> field, string[] names)
    {
        foreach (var name in names)
        {
            var offset = field(name);

            if (offset > 0) return offset;
        }

        return -1;
    }
}
