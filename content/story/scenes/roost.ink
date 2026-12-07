// Rafi's roost. A scene file: lines that start with >> name a spoken line by its id.
//
// The roost has too many independent choices to walk every combination (the three groups in any order, a miss or
// not at each count, each answer at the bells, three reply moments). So the first choice picks what a walk
// varies: the replies, the order the groups come home, the counts, a Gearling found before Rafi asked, or
// coming without Rafi. Everything else takes its plainest path. Between them the walks say every line, and every
// line is said after everything it depends on.
//
// Not walked here: the two orders that fill the roost before the cover can come (one Gearling first, then the
// other six in one trip). The lines the lesson says on those orders (rafi.reveal, rafi.jolt.groan, rafi.jolt.ask)
// are worded to be true with or without a cover seen before.
VAR focus = "replies"
VAR rafi_reply = "none"
VAR home = 3
VAR roof = "out"
VAR barrel = "out"
VAR grass = "out"
VAR cover = false
VAR example_done = false
VAR handed_over = false
VAR miss_done = false
VAR asked_way = false
VAR asked_help = false
VAR alone = false
VAR all_home = false
VAR last = "none"
-> setup

=== setup ===
* [walk the replies]
    ~ focus = "replies"
    -> dock_reply
* [walk the order the groups come home]
    ~ focus = "order"
    -> roost_arrive
* [walk the counts and the bells]
    ~ focus = "counts"
    -> roost_arrive
* [walk a Gearling found before Rafi asked: the barrel was pushed over on the dock] # did: pushed the barrel over # did: found Nugget in the barrel # did: tipped Nugget out of the barrel
    ~ focus = "early"
    ~ barrel = "beside"
    -> roost_arrive
* [walk coming to the roost without Rafi]
    ~ focus = "alone"
    ~ alone = true
    -> roost_arrive
* [walk coming back after the game was closed]
    -> roost_reopen

= dock_reply
* [at the dock the child said "I'll help you look!"] # did: said they would help look
    ~ rafi_reply = "help"
* [at the dock the child asked "How many did you lose?"] # did: asked how many
    ~ rafi_reply = "many"
* [at the dock the child asked "A blue dog?"] # did: asked about the blue dog
    ~ rafi_reply = "dog"
* [at the dock the child said nothing]
-
-> roost_arrive

=== roost_arrive ===
{ alone:
    >> rafi.roost.call.01 # needs: alone
}
>> tassel.growl.01
>> rafi.growl.01
-> roost_three

=== roost_three ===
>> rafi.dawn.ask.01
* [count the three and set three on the bells] # did: counted the three at home
    >> sky.count.01
    >> rafi.dawn.how-many.01
    >> sky.think.01
    >> sky.tell.01
    >> rafi.dawn.chalk.01
* { focus == "counts" } [count the three and set another number] # did: counted the three at home
    >> sky.count.01
    >> rafi.dawn.how-many.01
    >> sky.think.01
    >> sky.tell.01
    >> rafi.count.01
    >> rafi.thats-how-many.01
* { focus == "counts" } [tap on and on until the count passes ten] # did: counted the three at home
    >> sky.count.01
    >> any:rafi.dawn.again
    >> sky.count.01
    >> rafi.dawn.how-many.01
    >> sky.think.01
    >> sky.tell.01
    >> rafi.dawn.chalk.01
* { focus == "counts" } [count the three, then walk away before telling] # did: counted the three at home
    >> sky.count.01
    >> rafi.dawn.how-many.01
    >> rafi.count.01
    >> rafi.thats-how-many.01
-
-> roost_ask

=== roost_ask ===
>> rafi.ask.01
{ barrel == "beside":
    // a runaway is already waiting beside the roost: no reply moment; it lines up and the first homecoming starts
    ~ barrel = "coming"
    -> roost_find.home_again
}
-> roost_ask_reply

=== roost_ask_reply ===
* { focus == "replies" } [say "Where should I look?"]
    >> child.reply.roost.where
    >> rafi.answer.where
* { focus == "replies" } [say "What do they look like?"]
    >> child.reply.roost.look-like
    >> rafi.answer.look-like
* { focus == "replies" } [say "I'll find them all!"]
    >> child.reply.roost.go
    >> rafi.answer.go
* [say nothing and set off]
-
-> roost_find

=== roost_find ===
{ roof == "home" && barrel == "home" && grass == "home":
    -> roost_ten
}
+ { roof == "out" && (focus == "order" || barrel == "home" || home == 3) } [go to the baker's roof] # did: climbed the trellis # did: got Boing and Dandy off the roof # did: got them off Plum's roof
    -> roost_find_roof
+ { barrel == "out" && (focus == "order" || roof == "home") } [go to the booming barrel] # did: pushed the barrel over # did: found Nugget in the barrel # did: tipped Nugget out of the barrel
    -> roost_find_barrel
+ { grass == "out" && (focus == "order" || (roof == "home" && barrel == "home")) } [go to the long grass] # did: walked into the long grass # did: found them in the long grass # did: walked the grass ones all the way home # did: Wag sniffed their shoes
    -> roost_find_grass
+ { not asked_help && focus == "counts" } [get stuck, and take Tassel's help, one press after another] # did: asked Tassel for help
    ~ asked_help = true
    >> any:tassel.attention
    >> any:tassel.strategy.still-out # needs: home < 10
    // the third press shows a key outline on each empty perch, with no line
    >> any:tassel.steps.next-group
    >> any:tassel.together
    -> roost_find

= home_again
{ not example_done:
    -> roost_first_home
}
-> roost_turns

=== roost_find_roof ===
// No lines: the child climbs the trellis; Boing follows them down one bounce per rung, and Dandy floats down.
~ roof = "coming"
-> roost_find.home_again

=== roost_find_barrel ===
// No lines: the child pushes the barrel over; Nugget rolls out, giggles and follows.
~ barrel = "coming"
-> roost_find.home_again

=== roost_find_grass ===
// No lines: Zoom, Wag, Hike and Tock fall in behind the child; Wag sniffs their shoes.
~ grass = "coming"
-> roost_find.home_again

=== roost_first_home ===
~ example_done = true
>> rafi.example.start.01
>> rafi.count.01
>> rafi.example.last.01
{ grass == "coming":
    // four came: Rafi counted two of them up (five home), so the gust and the cover come before the child's turn
    -> roost_gust
}
// one or two came: Rafi counted them all up himself
-> landed

= landed
{ roof == "coming":
    ~ roof = "home"
    ~ home = home + 2
    >> rafi.found.roof.01 # needs: roof == 'home'
}
{ barrel == "coming":
    ~ barrel = "home"
    ~ home = home + 1
    >> rafi.found.barrel.01 # needs: barrel == 'home'
}
{ home >= 5 && home < 10 && not cover:
    -> roost_gust
}
-> roost_find

=== roost_gust ===
~ cover = true
>> rafi.gust.01
{ grass == "coming":
    -> roost_turns
}
-> roost_find

=== roost_turns ===
{ not handed_over:
    ~ handed_over = true
    >> any:rafi.handover
}
+ [tap the board's number, then each one waiting] # did: counted on from the board
    >> sky.count.01
    -> landed
+ { focus != "replies" && not miss_done && not cover } [tap a waiting one first, with no start number] # did: started again from one
    ~ miss_done = true
    >> sky.count.01
    >> any:rafi.bump
    -> try_again
+ { focus != "replies" && not miss_done && cover } [tap a waiting one first, with the top row under the cover] # did: started again from one
    ~ miss_done = true
    >> sky.count.01
    >> any:rafi.bump-hidden # needs: cover
    -> try_again
+ { focus != "replies" && not miss_done } [tap one that is already home after the board] # did: counted one twice
    ~ miss_done = true
    >> sky.count.01
    >> any:rafi.gap
    -> try_again
+ { focus != "replies" && not miss_done && home >= 8 } [count past ten] # did: counted past ten
    ~ miss_done = true
    >> sky.count.01
    >> any:rafi.no-perch
    -> try_again

= try_again
+ [count again, from the board's number] # did: counted on from the board
    >> sky.count.01
    >> any:rafi.fixed
    -> landed
+ [ask Tassel for help, one step after another] # did: asked Tassel for help
    >> any:tassel.attention
    >> any:tassel.strategy.where-start
    >> any:tassel.strategy.home-already
    { cover:
        >> any:tassel.strategy.under-cover # needs: cover
        >> any:tassel.strategy.in-view # needs: cover
    }
    >> any:tassel.strategy.two-numbers
    >> any:tassel.strategy.everyone-turn
    >> any:tassel.steps.start-here
    >> any:tassel.steps.now-this-one
    >> any:tassel.together
    + + [count again, with Tassel pointing] # did: counted on from the board
        >> sky.count.01
        -> landed

= landed
{ roof == "coming":
    ~ roof = "home"
    ~ home = home + 2
    >> rafi.found.roof.01 # needs: roof == 'home'
}
{ barrel == "coming":
    ~ barrel = "home"
    ~ home = home + 1
    >> rafi.found.barrel.01 # needs: barrel == 'home'
}
{ grass == "coming":
    ~ grass = "home"
    ~ home = home + 4
    >> rafi.found.long-grass.01 # needs: grass == 'home'
}
{ home >= 5 && home < 10 && not cover:
    -> roost_gust
}
-> roost_find

=== roost_ten ===
>> rafi.reveal.01 # did: found every one # did: found the lost ones
+ [count all ten, one number each] # did: counted all ten # did: counted them all up # did: counted every one of them up
    >> sky.count.01
    -> bell
+ { focus == "counts" } [count nine and miss one] # did: missed one
    >> sky.count.01
    >> any:rafi.ten.no-bell
    + + [count the one that was missed] # did: counted all ten # did: counted them all up # did: counted every one of them up
        >> sky.count.01
        -> bell
    + + [ask Tassel for help, one step after another] # did: asked Tassel for help
        >> any:tassel.strategy.everyone-turn
        >> any:tassel.steps.top-row
        >> any:tassel.steps.bottom-row
        + + + [count the one that was missed] # did: counted all ten # did: counted them all up # did: counted every one of them up
            >> sky.count.01
            -> bell
+ { focus == "counts" } [count one of them twice] # did: counted one twice
    >> sky.count.01
    >> any:rafi.ten.again
    + + [count them all again, one number each] # did: counted all ten # did: counted them all up # did: counted every one of them up
        >> sky.count.01
        -> bell
    + + [ask Tassel for help]
        >> any:tassel.strategy.two-numbers
        + + + [count them all again, one number each] # did: counted all ten # did: counted them all up # did: counted every one of them up
            >> sky.count.01
            -> bell

= bell
>> rafi.cheer.01
-> roost_jolt

=== roost_jolt ===
// the five on the bottom row hop down: three to the line, two to the fence
~ cover = true
~ home = 5
>> rafi.jolt.groan.01
>> rafi.jolt.fence.01
>> rafi.jolt.ask.01
-> roost_check

=== roost_check ===
+ [ring eight on the bell bar] # did: rang the right bell
    ~ home = 8
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.exact
    -> roost_last_two
+ { focus == "counts" } [ring six or seven: too few] # did: rang too small a number
    ~ home = 7
    ~ last = "few"
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.waiting
    // Rafi lifts the front of the cover and asks again
    ~ cover = false
    >> any:rafi.told.try-again
    -> again
+ { focus == "counts" } [ring nine or ten: too many] # did: rang too big a number
    ~ last = "many"
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.hollow
    // the three hop back down; Rafi lifts the front of the cover and asks again
    ~ cover = false
    >> any:rafi.told.try-again
    -> again
+ { focus == "counts" } [ring five: the number already home] # did: rang the number already home
    ~ last = "nothing"
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.nothing
    ~ cover = false
    >> any:rafi.told.try-again
    -> again

= again
+ [ring eight on the bell bar] # did: rang the right bell
    ~ home = 8
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.exact
    -> roost_last_two
+ [ring the number already home again] # did: rang the number already home
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.nothing
    >> rafi.count.01
    >> rafi.thats-how-many.01
    >> any:rafi.told.need-numbers
    + + [ring eight on the bell bar] # did: rang the right bell
        ~ home = 8
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_last_two
+ [ask Tassel for help, one step after another] # did: asked Tassel for help
    >> any:tassel.attention
    { last == "few":
        >> any:tassel.strategy.everyone-turn
    }
    { last == "many":
        >> any:tassel.strategy.two-numbers
    }
    { last == "nothing":
        >> any:tassel.strategy.home-already
    }
    >> any:tassel.steps.one-new
    + + [ring eight on the bell bar] # did: rang the right bell
        ~ home = 8
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_last_two

=== roost_last_two ===
>> rafi.last-two.call.01
>> rafi.last-two.ask.01
+ { focus == "counts" } [ask Tassel for help before ringing] # did: asked Tassel for help
    >> any:tassel.attention
    { cover:
        >> any:tassel.strategy.how-many-under # needs: cover
    - else:
        >> any:tassel.strategy.first-new
    }
    + + [ring ten on the bell bar] # did: rang the right bell
        ~ home = 10
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_thanks
+ [ring ten on the bell bar] # did: rang the right bell
    ~ home = 10
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.exact
    -> roost_thanks
+ { focus == "counts" } [ring nine: one is left waiting] # did: rang too small a number
    ~ home = 9
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.waiting
    + + [ring ten on the bell bar] # did: rang the right bell
        ~ home = 10
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_thanks
+ { focus == "counts" } [ring eight again: nothing new rings] # did: rang the number already home
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.nothing
    + + [ring ten on the bell bar] # did: rang the right bell
        ~ home = 10
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_thanks

=== roost_thanks ===
~ all_home = true
>> rafi.thanks.01
{ rafi_reply == "help":
    >> rafi.thanks.remember-help # needs: rafi_reply == 'help'
}
{ rafi_reply == "many":
    >> rafi.thanks.remember-many # needs: rafi_reply == 'many'
}
{ rafi_reply == "dog":
    >> rafi.thanks.remember-dog # needs: rafi_reply == 'dog'
}
>> rafi.draw.01
>> rafi.draw.02
-> roost_thanks_reply

=== roost_thanks_reply ===
* { focus == "replies" } [say "That's me!"]
    >> child.reply.thanks.me
    >> rafi.answer.me
* { focus == "replies" } [say "That doesn't look like me!"]
    >> child.reply.thanks.not-me
    >> rafi.answer.not-me
* { focus == "replies" } [say "Is Tassel in it?"]
    >> child.reply.thanks.tassel
    >> rafi.answer.tassel
    >> tassel.squiggle.01
* [say nothing]
-
-> END

=== roost_reopen ===
// Reached from anywhere in the roost when the game is closed and opened again; walked once here.
* [some Gearlings are still out]
    >> rafi.welcome-back.01 # needs: home < 10 # ok: not-back the game was closed and opened again, so the child has been at the roost before
    -> END
* [all ten are home]
    ~ home = 10
    ~ roof = "home"
    ~ barrel = "home"
    ~ grass = "home"
    >> rafi.welcome-back.02 # needs: home == 10 # ok: not-back the game was closed and opened again, so the child has been at the roost before
    -> END
