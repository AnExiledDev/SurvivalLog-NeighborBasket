using System;
using System.IO;
using Jint;
using Xunit;

namespace NeighborBasket.Tests;

/// <summary>
/// The basket station and the button that brings it back from the game's screen, with page.js run in Jint on a fake
/// root page and inventory page.
/// </summary>
public class StationButtonTests
{
    private const string Answer =
        "{ labels: { station: 'Basket station', game: 'Game screen', cells: '{0}/{1}' }, items: [], basket: [], places: [], bag: 1, cols: 5, gridRows: 3, rows: [] }";

    private readonly Engine _engine = new();

    public StationButtonTests()
    {
        _engine.Execute(Resource("NeighborBasket.Tests.PhoneFake.js"));
        _engine.Execute(Resource("ExiledToolkit.api.js"));
        _engine.Execute(Resource("ExiledToolkit.look.js"));
        _engine.Execute(Resource("NeighborBasket.page.js"));
        _engine.Execute("var frame = openBasket(); var doc = frame.contentDocument; tick(); window.__slneighborbasket.station(" + Answer + ");");
    }

    // The station's three panes need about 1350 px side by side. On a narrower screen the Toolkit draws it smaller,
    // so the take-from list keeps room for item names.
    [Fact]
    public void The_station_asks_the_toolkit_to_draw_it_smaller_on_a_screen_too_narrow_for_it()
    {
        _engine.Execute("var entry = (window.__exiledUiWait || []).filter(function (e) { return e[0] === stationIn(frame); })[0];");

        Assert.True(_engine.Evaluate("!!entry && entry[1].fitWidth === true").AsBoolean());
        Assert.True(_engine.Evaluate("entry[1].fit === stationIn(frame).querySelector('.nbs-fit')").AsBoolean());
    }

    // AetherStorage loads its own copy of the inventory page as Backpack.html, into the game's frame.
    [Fact]
    public void The_station_opens_on_an_inventory_page_whose_file_another_mod_renamed()
    {
        _engine.Execute("frame.style.display = 'none'; BACKPACK_URL = 'file:///mods/cache/Backpack.html'; var renamed = openBasket(); renamed.id = 'Backpack'; tick(); window.__slneighborbasket.station(" + Answer + "); tick();");

        Assert.Equal("flex", _engine.Evaluate("String((stationIn(renamed) || { style: {} }).style.display)").AsString());
    }

    // Game screen hides the station and shows the game's basket screen. The player still needs a way back.
    [Fact]
    public void The_button_on_the_game_screen_brings_the_station_back()
    {
        _engine.Execute("goToGameScreen(frame); tick(); var open = doc.getElementById('slnb-station-open');");

        Assert.Equal("none", _engine.Evaluate("stationIn(frame).style.display").AsString());
        Assert.Equal("block", _engine.Evaluate("open.style.display").AsString());
        Assert.Equal("Basket station", _engine.Evaluate("open.textContent").AsString());

        _engine.Execute("open.listeners.click.forEach(function (callback) { callback({ target: open, stopPropagation: function () {} }); }); tick();");

        Assert.Equal("flex", _engine.Evaluate("stationIn(frame).style.display").AsString());
        Assert.Equal("none", _engine.Evaluate("open.style.display").AsString());
    }

    private static string Resource(string name)
    {
        using var stream = typeof(StationButtonTests).Assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException(name + " is not embedded in the test assembly");
        using var reader = new StreamReader(stream);

        return reader.ReadToEnd();
    }
}
