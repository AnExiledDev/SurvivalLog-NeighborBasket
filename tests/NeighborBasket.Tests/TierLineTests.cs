using System;
using System.Collections.Generic;
using System.IO;
using ExiledToolkit.Web;
using Jint;
using NeighborBasket.Core;
using Xunit;

namespace NeighborBasket.Tests;

/// <summary>Her tier and when it next drops share one line, joined the way the game language does.</summary>
public class TierLineTests
{
    [Theory]
    [InlineData(false, "{0}, {1}")]
    [InlineData(true, "{0}\uff0c{1}")]
    public void The_station_and_the_phone_get_the_join_for_the_game_language(bool isChinese, string clause)
    {
        Assert.Contains("\"clause\":" + JsText.Literal(clause), StationView.Labels(isChinese));
        Assert.Contains("\"clause\":" + JsText.Literal(clause), AppView.Json(null, null, null, 12, new List<LogEntry>(), isChinese));
    }

    [Fact]
    public void The_station_joins_the_tier_and_its_drop_time_with_the_clause_it_was_sent()
    {
        var engine = new Engine();

        engine.Execute(Resource("NeighborBasket.Tests.PhoneFake.js"));
        engine.Execute(Resource("ExiledToolkit.api.js"));
        engine.Execute(Resource("ExiledToolkit.look.js"));
        engine.Execute(Resource("NeighborBasket.page.js"));
        engine.Execute("var frame = openBasket(); tick(); window.__slneighborbasket.station({ labels: { cells: '{0}/{1}', clause: '{0}\\uff0c{1}' }, " +
            "items: [], basket: [], places: [], bag: 1, cols: 5, gridRows: 3, rows: [{ label: 'Condition', value: 'drops in 5 h', tier: 'Tier 3' }] });");

        Assert.Equal("ConditionTier 3\uff0cdrops in 5 h", engine.Evaluate("stationIn(frame).querySelectorAll('.ex-fig')[0].textContent").AsString());
    }

    private static string Resource(string name)
    {
        using var stream = typeof(TierLineTests).Assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException(name + " is not embedded in the test assembly");
        using var reader = new StreamReader(stream);

        return reader.ReadToEnd();
    }
}
