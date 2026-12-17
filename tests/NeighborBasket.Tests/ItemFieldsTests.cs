using System.Collections.Generic;
using NeighborBasket.Core;
using Xunit;

namespace NeighborBasket.Tests;

public class ItemFieldsTests
{
    // BaseEntity, BaseAgent and ItemData as Survival Log 1.2.24330 lays them out (cs-stubs il2cpp.cs).
    private static readonly Dictionary<string, int> Entity = new() { ["<InstanceId>k__BackingField"] = 0x10 };

    private static readonly Dictionary<string, int> Agent = new() { ["<InstanceId>k__BackingField"] = 0x10, ["<AgentConfigId>k__BackingField"] = 0x30 };

    private static Dictionary<string, int> Item12() => new()
    {
        ["<InstanceId>k__BackingField"] = 0x10,
        ["_ownerId"] = 0x30,
        ["<Locked>k__BackingField"] = 0x38,
        ["<ItemConfigId>k__BackingField"] = 0x3C,
        ["<ItemCount>k__BackingField"] = 0x40,
        ["<ItemSize>k__BackingField"] = 0x4C,
        ["<BagPos>k__BackingField"] = 0x54,
        ["<UseTimes>k__BackingField"] = 0x5C,
        ["<MaxUseTimes>k__BackingField"] = 0x60,
        ["<InstanceWeight>k__BackingField"] = 0x8C,
    };

    private static int In(Dictionary<string, int> fields, string name) => fields.TryGetValue(name, out var offset) ? offset : -1;

    [Fact]
    public void Game_1_2_owner_is_read_from_its_plain_field()
    {
        var item = Item12();

        var offsets = ItemFields.Find(name => In(Entity, name), name => In(Agent, name), name => In(item, name));

        Assert.NotNull(offsets);
        Assert.Equal(new ItemOffsets(0x10, 0x30, 0x30, 0x3C, 0x40, 0x4C, 0x54, 0x5C, 0x60, 0x8C), offsets);
    }

    [Fact]
    public void Older_game_owner_is_still_found_under_its_old_name()
    {
        var item = Item12();
        item.Remove("_ownerId");
        item["<OwnerId>k__BackingField"] = 0x28;

        var offsets = ItemFields.Find(name => In(Entity, name), name => In(Agent, name), name => In(item, name));

        Assert.Equal(0x28, offsets?.OwnerId);
    }

    [Theory]
    [InlineData("_ownerId")]
    [InlineData("<ItemCount>k__BackingField")]
    [InlineData("<InstanceWeight>k__BackingField")]
    public void Any_missing_item_field_turns_the_memory_read_off(string missing)
    {
        var item = Item12();
        item.Remove(missing);

        Assert.Null(ItemFields.Find(name => In(Entity, name), name => In(Agent, name), name => In(item, name)));
    }

    [Fact]
    public void A_missing_furniture_config_id_turns_the_memory_read_off()
    {
        var item = Item12();

        Assert.Null(ItemFields.Find(name => In(Entity, name), _ => -1, name => In(item, name)));
    }

    [Fact]
    public void An_offset_at_the_object_header_counts_as_missing()
    {
        var item = Item12();
        item["_ownerId"] = 0;

        Assert.Null(ItemFields.Find(name => In(Entity, name), name => In(Agent, name), name => In(item, name)));
    }
}
