using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using ExiledToolkit.Kit;
using ExiledToolkit.Web;

namespace NeighborBasket.Core;

/// <summary>
/// One stack as the basket station shows it. Value is what the whole stack counts for when she scores the basket,
/// Weight the whole stack's weight in the game's units, Width and Height its cells, X and Y its top-left cell when it
/// sits in the basket. Icon is the game's web icon path.
/// </summary>
public sealed record StationItem(long Id, long OwnerId, int ConfigId, string Name, string Icon, int Category, int Value, int Count, int Weight, int Width, int Height, bool IsForbidden, int X = 0, int Y = 0, bool Breaks = false)
{
    public Candidate ToCandidate() => new(Id, OwnerId, ConfigId, Category, Value, Count, IsForbidden, Weight, Width, Height);

    public Cells Cells => new(X, Y, Width, Height);
}

/// <summary>
/// A place items come from: the player's bag or one storage at home. Icon is the furniture table's picture path, empty
/// for the bag and for storages the table has no picture of.
/// </summary>
public sealed record Place(long Id, string Name, string Icon = "");

/// <summary>
/// What the station shows: the basket's grid, weight and contents, and every stack at hand with the places they sit in.
/// BagId is the player's own bag, which Fill leaves alone. Weights are in the game's units.
/// </summary>
public sealed record StationData(int Cols, int Rows, float MaxWeight, float UsedWeight, IReadOnlyList<StationItem> InBasket, IReadOnlyList<StationItem> Sources, IReadOnlyList<Place> Places, long BagId)
{
    public Basket ToBasket(BasketWish wish, IReadOnlyCollection<int> categoriesInBasket) =>
        new(Cols, Rows, InBasket.Select(item => item.Cells).ToList(), MaxWeight > 0 ? System.Math.Max(0f, MaxWeight - UsedWeight) : float.PositiveInfinity, categoriesInBasket);
}

/// <summary>
/// Builds the basket station's data for the page: her status rows, what Fill would do and where its picks go, the
/// basket's contents, every place and every stack at hand, and the labels in the game's language. A stack is marked
/// wanted when she wishes for its category, and the stacks go out wanted first, then by value.
/// </summary>
public static class StationView
{
    public static string Json(StationData data, BasketWish wish, NeedState? need, Tracker? tracker, string? troubleName, FillResult? plan, int warnHours, bool isChinese, IReadOnlyDictionary<int, string>? names = null)
    {
        var wanted = Wanted(wish);
        var held = data.InBasket.Select(item => item.Category).ToHashSet();
        var json = new StringBuilder("{");

        json.Append("\"day\":").Append(JsText.Literal(need is { IsActive: true } ? Texts.AppDay.Say(isChinese, need.Day) : ""));
        json.Append(",\"rows\":[").Append(string.Join(",", CardView.Rows(need, tracker, troubleName, warnHours, isChinese).Select(CardView.RowJson))).Append(']');
        json.Append(",\"plan\":").Append(JsText.Literal(plan == null ? "" : CardView.PlanText(plan, isChinese)));
        json.Append(",\"gain\":").Append(plan?.Gain ?? 0);
        json.Append(",\"picks\":[").Append(string.Join(",", (plan?.Picks ?? new Pick[0]).Select(pick => "{\"id\":" + pick.Item.ItemId + ",\"x\":" + pick.X + ",\"y\":" + pick.Y + ",\"q\":" + pick.Item.Count + "}"))).Append(']');
        json.Append(",\"away\":").Append(wish.IsAway ? "true" : "false");
        json.Append(",\"dying\":").Append(wish.IsDying ? "true" : "false");
        json.Append(",\"wishes\":[").Append(string.Join(",", Wishes(wish).Select(category => WishJson(category, wish, names, isChinese)))).Append(']');
        json.Append(",\"cols\":").Append(data.Cols);
        json.Append(",\"gridRows\":").Append(data.Rows);
        json.Append(",\"max\":").Append(Number(data.MaxWeight));
        json.Append(",\"used\":").Append(Number(data.UsedWeight));
        json.Append(",\"bag\":").Append(data.BagId);
        json.Append(",\"basket\":[");

        for (var i = 0; i < data.InBasket.Count; i++) ItemJson(json, i > 0, data.InBasket[i], wanted, true, null);

        json.Append(']');
        json.Append(",\"places\":[").Append(string.Join(",", data.Places.Select(place => "{\"id\":" + place.Id + ",\"name\":" + JsText.Literal(place.Name) + ",\"ic\":" + JsText.Literal(place.Icon) + "}"))).Append(']');
        var gains = new Dictionary<long, (double One, double Stack)?>(data.Sources.Count);

        foreach (var item in data.Sources) gains[item.Id] = wish.IsDying || item.IsForbidden ? null : FillPlan.ItemGain(item.ToCandidate(), wish, held, Rates.Game);

        json.Append(",\"items\":[");

        var isFirst = true;

        foreach (var item in Ordered(data.Sources, wanted, id => gains[id]))
        {
            ItemJson(json, !isFirst, item, wanted, false, gains[item.Id]);
            isFirst = false;
        }

        json.Append(']');
        json.Append(",\"labels\":").Append(Labels(isChinese));

        return json.Append('}').ToString();
    }

    /// <summary>
    /// The most progress for one item first, then for the whole stack; then wanted, the most valuable, and by name so
    /// ties hold still between refreshes. Stacks with no progress (refused, or while she is dying) go by the rest.
    /// </summary>
    public static IEnumerable<StationItem> Ordered(IEnumerable<StationItem> items, ISet<int> wanted, System.Func<long, (double One, double Stack)?>? gainOf = null) =>
        items.OrderByDescending(item => gainOf?.Invoke(item.Id)?.One ?? 0).ThenByDescending(item => gainOf?.Invoke(item.Id)?.Stack ?? 0)
            .ThenByDescending(item => wanted.Contains(item.Category) && !item.IsForbidden).ThenByDescending(item => item.Value).ThenBy(item => item.Name, System.StringComparer.Ordinal).ThenBy(item => item.Id);

    /// <summary>
    /// The categories she wants now, her trouble's first and then her wishes once she has named them. While she is dying
    /// only food helps, so it is the one thing she wants.
    /// </summary>
    public static IReadOnlyList<int> Wishes(BasketWish wish)
    {
        if (!wish.IsActive) return new int[0];
        if (wish.IsDying) return new[] { FillPlan.FoodCategory };

        var wishes = new List<int>();

        if (wish.CrisisCategory is { } crisis) wishes.Add(crisis);
        if (!wish.IsPending) wishes.AddRange(wish.Categories);

        return wishes.Distinct().ToList();
    }

    public static ISet<int> Wanted(BasketWish wish) => new HashSet<int>(Wishes(wish));

    private static string WishJson(int category, BasketWish wish, IReadOnlyDictionary<int, string>? names, bool isChinese)
    {
        var name = names != null && names.TryGetValue(category, out var known) ? known
            : category == FillPlan.FoodCategory ? Texts.Food.Pick(isChinese)
            : category.ToString(CultureInfo.InvariantCulture);

        return "{\"c\":" + category + ",\"n\":" + JsText.Literal(name) + ",\"trouble\":" + (!wish.IsDying && category == wish.CrisisCategory ? "true" : "false") + "}";
    }

    /// <summary>
    /// One stack. cfg is its item kind, for Info Pack's tooltip, and c its category, which her wishes go by. Its value stays out: the page never shows it, and food
    /// loses value as it spoils, which would make every answer new and redraw the station each time. g1 and gs are the
    /// progress one item and the whole stack would add on top of the basket as it is, left out while she is dying (only
    /// food counts then) and for what she refuses.
    /// </summary>
    private static void ItemJson(StringBuilder json, bool isAfterAnother, StationItem item, ISet<int> wanted, bool isInBasket, (double One, double Stack)? gain)
    {
        if (isAfterAnother) json.Append(',');

        json.Append("{\"id\":").Append(item.Id);
        json.Append(",\"owner\":").Append(item.OwnerId);
        json.Append(",\"cfg\":").Append(item.ConfigId);
        json.Append(",\"c\":").Append(item.Category);
        json.Append(",\"n\":").Append(JsText.Literal(item.Name));
        json.Append(",\"ic\":").Append(JsText.Literal(item.Icon));
        json.Append(",\"q\":").Append(item.Count);
        json.Append(",\"kg\":").Append(item.Weight);
        json.Append(",\"w\":").Append(item.Width);
        json.Append(",\"h\":").Append(item.Height);
        json.Append(",\"wanted\":").Append(wanted.Contains(item.Category) && !item.IsForbidden ? "true" : "false");
        json.Append(",\"no\":").Append(item.IsForbidden ? "true" : "false");

        if (gain is { } g) json.Append(",\"g1\":").Append(Gain(g.One)).Append(",\"gs\":").Append(Gain(g.Stack));

        json.Append(",\"x\":").Append(item.X).Append(",\"y\":").Append(item.Y);

        if (isInBasket && item.Breaks) json.Append(",\"br\":true");

        json.Append('}');
    }

    private static string? _englishLabels;
    private static string? _chineseLabels;

    /// <summary>The station's labels in one language; they never change while the game runs, so each is built once.</summary>
    public static string Labels(bool isChinese) => isChinese ? _chineseLabels ??= BuildLabels(true) : _englishLabels ??= BuildLabels(false);

    private static string BuildLabels(bool isChinese)
    {
        var labels = new (string Key, Phrase Text)[]
        {
            ("title", Texts.AppTitle), ("station", Texts.StationButton), ("game", Texts.GameScreen), ("takeFrom", Texts.TakeFrom), ("takeFromSub", Texts.TakeFromSub),
            ("allStorage", Texts.AllStorage), ("storage", Texts.StorageGroup), ("onYou", Texts.OnYou), ("bag", Texts.YourBag), ("sheWants", Texts.SheWants),
            ("everything", Texts.Everything), ("search", Texts.Search), ("wanted", Texts.WantedTag), ("nothing", Texts.NothingHere), ("nothingWanted", Texts.NothingWanted),
            ("addHint", Texts.AddHint), ("basket", Texts.BasketTitle), ("cells", Texts.Cells), ("takeHint", Texts.TakeHint), ("weight", Texts.WeightLabel),
            ("kgFree", Texts.KgFree), ("progress", Texts.AppProgress), ("ifSent", Texts.IfSent), ("send", Texts.SendButton), ("nextDoor", Texts.NextDoor),
            ("fill", Texts.FillButton), ("fillTitle", Texts.FillTitle), ("putAway", Texts.PutAwayButton),
            ("putAwayTitle", Texts.PutAwayTitle), ("callBack", Texts.CallBackButton), ("callBackTitle", Texts.CallBackTitle), ("away", Texts.Away), ("each", Texts.ProgressEach), ("one", Texts.ProgressOne),
            ("toBag", Texts.TakeAllButton), ("toBagTitle", Texts.TakeAllTitle), ("breakDown", Texts.BreakButton), ("breakDownTitle", Texts.BreakTitle),
            ("clause", Texts.Clause), ("youHave", Texts.YouHave), ("youHaveNone", Texts.YouHaveNone), ("trouble", Texts.CardTrouble), ("pending", Texts.Pending),
        };

        return "{" + string.Join(",", labels.Select(label => JsText.Literal(label.Key) + ":" + JsText.Literal(label.Text.Pick(isChinese)))) + "}";
    }

    /// <summary>One decimal under 10, where a tenth still shows; whole numbers above.</summary>
    public static string Gain(double value) => value.ToString(value < 10 ? "0.#" : "0", CultureInfo.InvariantCulture);

    private static string Number(float value) => float.IsInfinity(value) || float.IsNaN(value) ? "0" : value.ToString("0.###", CultureInfo.InvariantCulture);
}
