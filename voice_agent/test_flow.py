"""
test_flow.py — the store conversation's state machine, without audio or LLM.

Run with:  .venv/bin/python test_flow.py
"""

import asyncio

import flow as F


class FakeFM:
    def __init__(self):
        self.state = {}
        self.current_node = None
        self.nodes = []

    async def set_node_from_config(self, node):
        self.nodes.append(node)
        self.current_node = node["name"]


calls = []


def fake_execute(name, args):
    calls.append((name, args))
    if name == "try_on_frame":
        return {"status": "shown_on_tryon", "sku": args["sku"], "name": "x", "brand": "y",
                "tryon_frame_id": "f", "tryon_variant_id": "v"}
    return {"status": "ok"}


F.execute_tool = fake_execute
pushed = []


async def push(msg):
    pushed.append(msg)


flow = F.StoreFlow(push)
fm = FakeFM()
results = []


def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name)


def say_text(node):
    return " ".join(a["text"] for a in node.get("pre_actions", []) if a.get("type") in ("say", "tts_say"))


def fn_names(node):
    return [f.name for f in node["functions"]]


async def main():
    global fm
    g = flow.greet_node()
    check("greeting is the fixed line", say_text(g) == F.HI.greeting)
    check("greet waits for the customer", g["respond_immediately"] is False)
    check("greet classifies the need or takes a budget at once", fn_names(g) == ["record_need", "set_preferences"])

    _, n = await flow._record_need({"need": "sunglasses"}, fm)
    check("sunglasses → prefs node with fixed question", n["name"] == "prefs" and say_text(n) == F.HI.ask_prefs)
    check("frame_type recorded", fm.state["prefs"]["frame_type"] == "sunglass")

    _, n = await flow._record_need({"need": "eye_test"}, fm)
    check("eye test → staff notified + fixed line", calls[-1][0] == "notify_staff" and say_text(n) == F.HI.eye_test)

    _, n = await flow._record_need({"need": "eyeglasses"}, fm)
    res, show = await flow._set_preferences({"max_price": 3000}, fm)
    frames = fm.state["frames"]
    check("search found try-on-able frames within budget", res["found"] > 0 and all(f["price"] <= 3000 for f in frames))
    check("frames cheapest first", [f["price"] for f in frames] == sorted(f["price"] for f in frames))
    acts = show["pre_actions"]
    check("show node: try-on action BEFORE the spoken line", acts[0]["type"] == "show_tryon" and acts[1]["type"] == "say")
    check("show node asks the fixed next question", say_text(show).endswith(F.HI.ask_next))
    check("price spoken in Devanagari words, no digits", not any(ch.isdigit() for ch in say_text(show)))
    check("show node tools", fn_names(show)[:5] == ["next_frame", "like_frame", "set_preferences", "change_budget", "finish"])

    await flow._show_tryon_action(acts[0], fm)
    check("try-on pushed to the browser", pushed[-1]["kind"] == "try_on_frame" and pushed[-1]["sku"] == frames[0]["sku"])
    check("try-on event carries price, shape, position",
          pushed[-1]["price"] == frames[0]["price"] and pushed[-1]["shape"] == frames[0]["shape"]
          and pushed[-1]["index"] == 0 and pushed[-1]["total"] == len(frames))

    # Walk to the end of the list.
    node = show
    for i in range(1, len(frames)):
        _, node = await flow._next_frame({}, fm)
        check(f"next_frame → frame {i}", node["name"] == f"show_{i}")
    _, node = await flow._next_frame({}, fm)
    check("past the last frame → end_of_list", node["name"] == "end_of_list" and say_text(node) == F.HI.end_of_list)
    _, node = await flow._show_again({}, fm)
    check("show_again → first frame", node["name"] == "show_0")

    _, liked = await flow._like_frame({}, fm)
    check("like → 'liked' UI event for the frame on the face",
          pushed[-1]["kind"] == "liked" and pushed[-1]["sku"] == frames[0]["sku"])
    check("like → liked, offers more or the staff", liked["name"] == "liked" and "staff" in say_text(liked))
    _, bye = await flow._show_staff({}, fm)
    check("show staff → UI event, and their number is asked for",
          pushed[-1] == {"kind": "show_staff"} and bye["name"] == "goodbye" and say_text(bye) == F.HI.ask_phone)
    _, bye = await flow._show_staff({}, fm)
    check("their number is asked for only once", say_text(bye) == F.HI.show_staff)
    await flow._finish({}, fm)
    check("finish → session_end UI event", pushed[-1] == {"kind": "session_end"})

    res, node = await flow._set_preferences({"max_price": 10}, fm)
    check("nothing in budget → fixed no-results line, stay in prefs", res["found"] == 0 and say_text(node) == F.HI.no_results)

    fm.state["prefs"] = {}
    res, node = await flow._set_preferences({"max_price": 5000, "shape": "hexagon-nonexistent"}, fm)
    check("impossible shape → relaxed with fixed explanation", res["found"] > 0 and say_text(node).startswith(F.HI.relaxed))

    # Colours: the agent knows the colour on the face, never offers it again,
    # "next colour" cycles, and a like carries frame + colour.
    fm.state = {"prefs": {}}
    await flow._set_preferences({"max_price": 5000}, fm)
    frames = fm.state["frames"]
    multi = next(i for i, f in enumerate(frames) if len(F.tryon_colours(f["sku"])) > 1)
    single = next((i for i, f in enumerate(frames) if len(F.tryon_colours(f["sku"])) == 1), None)
    fm.state["idx"] = multi
    f = frames[multi]
    colours = F.tryon_colours(f["sku"])
    default = F.resolve_tryon(f["sku"])["tryon_variant_id"]
    cur = next(c for c in colours if c["id"] == default)
    fm.state["colour"] = default
    node = flow.show_node(frames, multi)
    fn = next((x for x in node["functions"] if x.name == "change_colour"), None)
    others = [c["name"] for c in colours if c["id"] != default]
    check("change_colour offers only the OTHER colours", fn is not None and fn.properties["colour"]["enum"] == others)
    check("next_colour offered", "next_colour" in fn_names(node))
    prompt = node["task_messages"][0]["content"]
    check("prompt names the colour on the face", f"in {cur['name']} now" in prompt)

    res, _ = await flow._change_colour({"colour": cur["name"]}, fm)
    check("asking for the current colour → 'already', nothing pushed", res["status"] == "already_this_colour")

    i = next(k for k, c in enumerate(colours) if c["id"] == default)
    nxt = colours[(i + 1) % len(colours)]
    res, node = await flow._next_colour({}, fm)
    check("next_colour → the next colour in the list",
          pushed[-1]["kind"] == "set_colour" and pushed[-1]["variantId"] == nxt["id"] and fm.state["colour"] == nxt["id"])
    check("recoloured node: no try-on action, fixed colour line",
          node["pre_actions"][0]["type"] == "say" and nxt["name"] in say_text(node))
    check("recoloured node no longer offers the new colour",
          nxt["name"] not in next(x for x in node["functions"] if x.name == "change_colour").properties["colour"]["enum"])
    for _ in range(len(colours)):
        await flow._next_colour({}, fm)
    check("next_colour goes all the way round", fm.state["colour"] == nxt["id"])

    before = len(pushed)
    res, _ = await flow._change_colour({"colour": "Purple Polka"}, fm)
    check("unknown colour → error listing real colours, nothing pushed",
          res.get("error") and res["colours"] == [c["name"] for c in colours] and len(pushed) == before)

    _, liked = await flow._like_frame({}, fm)
    check("like carries frame + colour on the face",
          pushed[-1] == {"kind": "liked", "sku": f["sku"], "frameId": F.resolve_tryon(f["sku"])["tryon_frame_id"],
                         "variantId": fm.state["colour"]})
    check("liked line names the colour", nxt["name"] in say_text(liked))
    _, back = await flow._next_colour({}, fm)
    check("recolour after a like → back to showing (a new combination to like)", back["name"] == f"show_{multi}")
    if single is not None:
        node = flow.show_node(frames, single)
        check("one-colour frame: no colour functions, prompt says only one colour",
              "change_colour" not in fn_names(node) and "next_colour" not in fn_names(node)
              and "only in" in node["task_messages"][0]["content"])

    # Budget: "any" lifts the limit (also when a model sends it as 0), and
    # switching glasses ↔ sunglasses drops the shape asked for before.
    known = {"frame_type": "frame", "max_price": 1000, "shape": "round"}
    check("any budget lifts the limit", F.merge_prefs(known, {"any_budget": True}) == {"frame_type": "frame", "shape": "round"})
    check("max_price 0 means no limit", "max_price" not in F.merge_prefs(known, {"max_price": 0}))
    check("switching type drops the shape", F.merge_prefs(known, {"frame_type": "sunglass"}) == {"frame_type": "sunglass", "max_price": 1000})
    fm.state = {"prefs": {}}
    res, node = await flow._set_preferences({"any_budget": True}, fm)
    check("any budget → frames, not 'nothing in that budget'", res["found"] > 0 and node["name"] == "show_0")
    _, node = await flow._change_budget({}, fm)
    check("change budget → asks again", node["name"] == "prefs" and say_text(node) == F.HI.ask_prefs)

    # The customer puts a frame on themselves: the conversation is about that one.
    fm = FakeFM()
    dear = F.find_frames({})[0][-1]
    await flow.on_face(dear["sku"], F.resolve_tryon(dear["sku"])["tryon_variant_id"], fm)
    node = fm.nodes[-1]
    check("own frame → showing it, silently", node["pre_actions"] == [F._stage("show")] and node["respond_immediately"] is False)
    check("own frame → facts are that frame's", dear["name"] in node["task_messages"][0]["content"])
    await flow._like_frame({}, fm)
    check("'I like this' means the frame they put on", pushed[-1]["kind"] == "liked" and pushed[-1]["sku"] == dear["sku"])
    seen = len(fm.nodes)
    await flow.on_face(dear["sku"], F.resolve_tryon(dear["sku"])["tryon_variant_id"], fm)
    await flow.on_face("EN-NOPE", "x", fm)
    check("same frame again, or an unknown one → nothing", len(fm.nodes) == seen)
    # A frame outside their shortlist: "next" carries on in the shortlist.
    fm = FakeFM()
    await flow._set_preferences({"max_price": 1000}, fm)
    await flow.on_face(dear["sku"], F.resolve_tryon(dear["sku"])["tryon_variant_id"], fm)
    check("frame outside the shortlist is still theirs to like", fm.nodes[-1]["name"] == "show_own")
    fm.current_node, seen = "prefs", len(fm.nodes)
    first = fm.state["frames"][0]
    await flow.on_face(first["sku"], F.resolve_tryon(first["sku"])["tryon_variant_id"], fm)
    check("waiting for a budget → keeps waiting, but knows the frame",
          len(fm.nodes) == seen and fm.state["face"] == first["sku"])

    # Alone at the mirror: nobody is called and nothing needs typing.
    for lang, lines in F.LINES.items():
        # The number is asked for once, after choosing (ask_phone).
        text = " ".join(v for k, v in vars(lines).items() if isinstance(v, str) and k not in ("ask_phone", "ask_name"))
        check(f"{lang}: no other line asks for a number or says staff were called",
              not any(w in text for w in ("नंबर", "नाम बता", "बुला", "executive", "phone", "number", "called", "on their way")))
    en = F.StoreFlow(push, lang="en")
    check("English session: English lines and role", say_text(en.greet_node()) == F.EN.greeting and "English" in en.role)
    spoken = say_text(en.show_node(frames, 0))
    check("English price line", "rupees" in spoken and not any("\u0900" <= ch <= "\u097f" for ch in spoken))

    await onboarding()

    # Same inputs → identical lines (determinism).
    a = say_text(flow.show_node(frames, 0))
    b = say_text(flow.show_node(frames, 0))
    check("identical inputs give identical spoken text", a == b)


def event(node):
    return next(a["event"] for a in node["pre_actions"] if a["type"] == "ui_event")


async def onboarding():
    async def tap(fm, value=None, do="answer"):
        return await flow.on_page(do, {"question": fm.state["asking"], "value": value}, fm)

    fm = FakeFM()
    n = flow.start_node(fm)
    check("onboarding starts with their name, nothing to tap", n["name"] == "ask_name" and event(n)["options"] == [])
    check("the page gets the question that is spoken", event(n)["text"] == say_text(n) == F.HI.ask_name)
    check("the name is listened for first, no box to type in", event(n)["typing"] is False)
    _, n = await flow._save_answers({"name": "प्रिया जी"}, fm)
    check("a heard name is shown and checked", n["name"] == "ask_name_check" and event(n)["name"] == "प्रिया"
          and event(n)["typing"] is True and "प्रिया" in say_text(n))
    _, n = await flow._save_answers({"name_correct": True}, fm)
    check("yes → need, thanked by name", n["name"] == "ask_need" and "शुक्रिया प्रिया जी!" in say_text(n) and event(n)["name"] == "प्रिया")
    n = await tap(fm, "eyeglasses")
    check("glasses → where", n["name"] == "ask_use" and [o["id"] for o in event(n)["options"]] == list(F.USES))
    check("a double touch answers nothing", await flow.on_page("answer", {"question": "need", "value": "both"}, fm) is None)
    n = await tap(fm, "office")
    check("where → budget", n["name"] == "ask_budget")
    n = await tap(fm, "2000")
    check("budget → mirror opens, then the frame goes on", [a["type"] for a in n["pre_actions"]][:2] == ["ui_event", "show_tryon"]
          and event(n)["kind"] == "open_mirror" and event(n)["name"] == "प्रिया")
    first = fm.state["frames"][0]
    check("the first frame suits the office and the budget", "office" in F.frame_uses(first["sku"]) and first["price"] <= 2000)
    check("and says why", say_text(n).startswith("प्रिया जी, office के लिए, "))
    check("after the questions, touches on them do nothing", await flow.on_page("skip", {"question": "budget"}, fm) is None)

    fm = FakeFM()
    flow.start_node(fm)
    _, n = await flow._save_answers({"name": "Amit", "need": "sunglasses", "max_price": 7000}, fm)
    check("one sentence, three answers → the name is still checked", n["name"] == "ask_name_check")
    n = await tap(fm, "Amit")
    check("confirmed on the screen → only the use is asked", n["name"] == "ask_use")
    check("no office for sunglasses", "office" not in [o["id"] for o in event(n)["options"]] and say_text(n) == F.HI.ask_use_sun)
    n = await tap(fm, do="back")
    check("back → the question before, still knows the name", n["name"] == "ask_need" and "Amit" in say_text(n))
    n = await tap(fm, "sunglasses")
    n = await tap(fm, "going_out")
    ids = [o["id"] for o in event(n)["options"]]
    check("budgets that find nothing are not offered", n["name"] == "ask_budget" and "1000" not in ids and "any" in ids)
    _, n = await flow._save_answers({"max_price": 500}, fm)
    check("a spoken budget too low → asked again, mirror stays shut", n["name"] == "ask_budget" and say_text(n) == F.HI.no_results)
    n = await tap(fm, "any")
    check("any budget → frames, best for going out first", n["name"] == "show_0" and fm.state["frames"][0]["sku"] == "EN-1008")

    fm = FakeFM()
    flow.start_node(fm)
    n = await tap(fm, do="again")
    check("silence → the same question again, now with a box to type in", say_text(n) == F.HI.ask_name and event(n)["typing"] is True)
    n = await tap(fm, do="show")
    check("just show me, nothing known → mirror opens with nothing on",
          event(n)["kind"] == "open_mirror" and not any(a["type"] == "show_tryon" for a in n["pre_actions"]))
    fm = FakeFM()
    flow.start_node(fm)
    n = await tap(fm, do="skip")
    check("name skipped → need, without a name", n["name"] == "ask_need" and say_text(n) == F.HI.ask_need)
    n = await tap(fm, "eye_test")
    check("eye test → staff, and the glasses question stays", n["name"] == "ask_need" and say_text(n) == F.HI.eye_test)
    n = await tap(fm, "both")
    n = await tap(fm, do="show")
    check("just show me, something known → a frame goes on", n["name"] == "show_0")
    fm = FakeFM()
    flow.start_node(fm)
    for _ in F.QUESTIONS:
        n = await tap(fm, do="skip")
    check("every question skipped → mirror opens", event(n)["kind"] == "open_mirror" and fm.state["asking"] is None)
    check("names: no digits, sentences or titles", F.clean_name("Priya ji") == "Priya" and F.clean_name("98765") == ""
          and F.clean_name("मुझे तो बस चश्मा देखना है") == "" and F.clean_name("Anne-Marie") == "Anne-Marie")
    check("'ji', 'yes', 'why' … are not names", not any(F.clean_name(n) for n in ("ji", "जी", "हाँ जी", "yes", "why", "Customer", "Netra", "")))
    fm = FakeFM()
    flow.start_node(fm)
    _, n = await flow._save_answers({"name": "ji"}, fm)
    check("no real name heard → the name is asked again", n["name"] == "ask_name")
    _, n = await flow._save_answers({"name": "श्रेया"}, fm)
    _, n = await flow._save_answers({"name_correct": False, "name": "रोहन"}, fm)
    check("no, it's … → the new name is checked", n["name"] == "ask_name_check" and event(n)["name"] == "रोहन")
    _, n = await flow._save_answers({}, fm)
    check("nothing understood → still checking", n["name"] == "ask_name_check")
    _, n = await flow._save_answers({"name_correct": False}, fm)
    check("just no → asked again, the wrong name is gone", n["name"] == "ask_name" and say_text(n) == F.HI.ask_name_again
          and "name" not in fm.state["answers"] and event(n)["typing"] is True)
    n = await tap(fm, "Rohan")
    check("a typed name is not checked", n["name"] == "ask_need" and event(n)["name"] == "Rohan")
    n = await tap(fm, do="back")
    check("back from the next question → the name, to correct", n["name"] == "ask_name_check" and event(n)["name"] == "Rohan")
    _, n = await flow._save_answers({"need": "sunglasses"}, fm)
    check("already on to the next thing → the name was right", n["name"] == "ask_use" and fm.state["name_ok"])
    n = await tap(fm, "going_out")
    _, n = await flow._save_answers({"max_price": 5}, fm)
    check("'five' as a budget → five thousand", fm.state["answers"]["budget"] == 5000 and n["name"] == "show_0")
    text_flow = F.StoreFlow(flow._push_tryon, text_mode=True)
    fm = FakeFM()
    n = text_flow.start_node(fm)
    check("touch only: the box is there at once", event(n)["typing"] is True)
    _, n = await text_flow._save_answers({"name": "Asha"}, fm)
    check("touch only: no check", n["name"] == "ask_need")
    known = {f["sku"] for f in F.search_frames(limit=None)}
    from catalogue import _frame_uses
    check("frame_uses.csv: every product, known uses only",
          known <= set(_frame_uses) and all(u in F.USES for v in _frame_uses.values() for u in v))
    for lang, lines in F.LINES.items():
        check(f"{lang}: every answer has its words", set(lines.needs) == set(F.NEEDS) and set(lines.uses) == set(lines.for_use) == set(F.USES))


asyncio.run(main())
failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
raise SystemExit(1 if failed else 0)
