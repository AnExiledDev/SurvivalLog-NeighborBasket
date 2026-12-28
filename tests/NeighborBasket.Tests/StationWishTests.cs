using System;
using System.IO;
using Jint;
using Xunit;

namespace NeighborBasket.Tests;

/// <summary>
/// Her wishes on the basket station, the satiety bar while she is dying, the Send button and the close button, with
/// page.js run in Jint on a fake inventory page.
/// </summary>
public class StationWishTests
{
    private const string Labels =
        "{ cells: '{0}/{1}', sheWants: 'She wants', youHave: 'You have {0}', youHaveNone: 'You have none', trouble: 'Trouble', send: 'Send basket' }";

    private const string Data =
        "{ labels: " + Labels + ", cols: 5, gridRows: 3, rows: [], bag: 1, places: [{ id: 2, name: 'Chest' }, { id: 1, name: 'Bag' }], " +
        "wishes: [{ c: 9, n: 'Medicine', trouble: true }, { c: 4, n: 'Tools' }, { c: 6, n: 'Cloth' }], " +
        "basket: [{ id: 5, cfg: 5, c: 6, n: 'Rag', w: 1, h: 1, q: 1, x: 0, y: 0, ic: 'rag.png', wanted: true }], items: [" +
        "{ id: 7, cfg: 7, c: 4, n: 'Hammer', w: 1, h: 1, q: 3, owner: 2, ic: 'h.png', wanted: true, x: 0, y: 0 }, " +
        "{ id: 8, cfg: 8, c: 4, n: 'Saw', w: 1, h: 1, q: 2, owner: 1, ic: 's.png', wanted: true, x: 0, y: 0 }, " +
        "{ id: 9, cfg: 9, c: 2, n: 'Stone', w: 1, h: 1, q: 1, owner: 2, ic: 't.png', x: 1, y: 0 }] }";

    private readonly Engine _engine = new();

    public StationWishTests()
    {
        Run(Resource("NeighborBasket.Tests.PhoneFake.js"));
        Run(Resource("ExiledToolkit.api.js"));
        Run(Resource("ExiledToolkit.look.js"));
        Run(Resource("NeighborBasket.page.js"));
        Run("""
            var frame = openBasket();
            var game = frame.contentDocument.getElementById('app')._vnode.component.setupState;
            function click(node) { stationIn(frame).listeners.click.forEach(function (c) { c({ target: node, shiftKey: false, stopPropagation: function () {} }); }); }
            function names() { return stationIn(frame).querySelectorAll('[data-add]').map(function (el) { return el.querySelector('b').textContent; }).sort().join(); }
            function wish(at) { return stationIn(frame).querySelectorAll('[data-w]')[at]; }
            """);
    }

    [Fact]
    public void Each_wish_says_how_many_you_have_and_whether_the_basket_holds_one()
    {
        Open("");

        Assert.Equal("Medicine|Trouble|You have none", Pieces(0));
        Assert.Equal("Tools||You have 5", Pieces(1));
        Assert.False(Is("wish(1).classList.contains('hit')"));
        Assert.True(Is("wish(2).classList.contains('hit')"));
    }

    [Fact]
    public void Clicking_a_wish_lists_that_kind_from_everywhere_and_clicking_again_lists_all_wanted()
    {
        Open("");
        Run("click(wish(0)); tick();");
        Assert.Equal("", Text("names()"));

        Run("click(wish(1)); tick();");
        Assert.True(Is("wish(1).classList.contains('on')"));
        Assert.Equal("Hammer,Saw", Text("names()"));

        Run("click(wish(1)); tick();");
        Assert.False(Is("wish(1).classList.contains('on')"));
    }

    [Fact]
    public void The_satiety_bar_shows_only_while_she_is_dying()
    {
        Open("game.basketWish = { show: true, tier: 2, cur: 10, max: 100, chips: [], dying: false, satiety: 0, satietyHigh: 70 };");
        Assert.Equal("none", Text("stationIn(frame).__slots.satiety.style.display"));

        Open("game.basketWish = { show: true, tier: 0, cur: 10, max: 100, chips: [], dying: true, satiety: 22, satietyMin: 40, satietyHigh: 70 };");
        Assert.NotEqual("none", Text("stationIn(frame).__slots.satiety.style.display"));
        Assert.Contains("22 / 70", Text("stationIn(frame).__slots.satiety.textContent"));
    }

    [Fact]
    public void A_basket_over_the_limit_cannot_be_sent_and_says_why()
    {
        Open("");
        Assert.False(Is("!!stationIn(frame).__slots.send.disabled"));

        Open("game.basketOverflow = true; game.basketHintText = 'At most 15 items';");
        Assert.True(Is("!!stationIn(frame).__slots.send.disabled"));
        Assert.Equal("At most 15 items", Text("stationIn(frame).__slots.warn.textContent"));
    }

    [Fact]
    public void The_close_button_closes_the_basket_the_way_the_game_does()
    {
        Open("var closed = 0; game.onClose = function () { closed++; };");
        Run("click(stationIn(frame).querySelectorAll('[data-act]').filter(function (el) { return el.getAttribute('data-act') === 'close'; })[0]);");

        Assert.Equal(1, _engine.Evaluate("closed").AsNumber());
    }

    private void Open(string before) => Run(before + " tick(); window.__slneighborbasket.station(" + Data + "); tick();");

    private string Pieces(int at) =>
        Text($"[wish({at}).querySelector('span').textContent, wish({at}).querySelector('u').textContent, wish({at}).querySelector('small').textContent].join('|')");

    private void Run(string script) => _engine.Execute(script);
    private bool Is(string script) => _engine.Evaluate(script).AsBoolean();
    private string Text(string script) => _engine.Evaluate(script).AsString();

    private static string Resource(string name)
    {
        using var stream = typeof(StationWishTests).Assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException(name + " is not embedded in the test assembly");
        using var reader = new StreamReader(stream);

        return reader.ReadToEnd();
    }
}
