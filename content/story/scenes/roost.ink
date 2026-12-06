// Rafi's roost. A scene file: lines that start with >> name a spoken line by its id.
//
// The roost has too many independent choices to walk every combination (the three groups in any order, a miss or
// not at each count, each answer at the bells, three reply moments). So the first choice picks what a walk
// varies: the replies, the order the groups come home, or the counts. Everything else takes its plainest path.
// Between them the three walks say every line, and every line is said after everything it depends on.
VAR focus = "replies"
VAR rafi_reply = "none"
VAR home = 3
VAR roof = "out"
VAR barrel = "out"
VAR grass = "out"
VAR cover = false
VAR example_done = false
VAR miss_done = false
VAR asked_way = false
VAR asked_help = false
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
>> tassel.growl.01
>> rafi.growl.01
-> roost_three

=== roost_three ===
>> rafi.dawn.ask.01
* [count the three and ring the bell for three] # did: counted the three at home
    >> sky.count.01
    >> rafi.dawn.how-many.01
    >> sky.think.01
    >> sky.tell.01
    >> rafi.dawn.chalk.01
* { focus == "counts" } [count the three and ring another bell] # did: counted the three at home
    >> sky.count.01
    >> rafi.dawn.how-many.01
    >> sky.think.01
    >> sky.tell.01
    >> rafi.count.01
    >> rafi.thats-how-many.01
-
-> roost_ask

=== roost_ask ===
>> rafi.ask.01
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
+ { roof == "out" && (focus == "order" || barrel == "home" || home == 3) } [climb the trellis and lead the roof pair home] # did: climbed the trellis # did: got Boing and Dandy off the roof # did: got them off Plum's roof
    ~ roof = "coming"
    -> home_again
+ { barrel == "out" && (focus == "order" || roof == "home") } [push the barrel over and lead that one home] # did: pushed the barrel over # did: found Nugget in the barrel # did: tipped Nugget out of the barrel
    ~ barrel = "coming"
    -> home_again
+ { grass == "out" && (focus == "order" || (roof == "home" && barrel == "home")) } [walk into the long grass and lead the four home] # did: walked into the long grass # did: found them in the long grass # did: walked the grass ones all the way home
    ~ grass = "coming"
    -> home_again
+ { not asked_way && focus == "counts" } [press the Tassel button to ask the way] # did: asked Tassel the way
    ~ asked_way = true
    >> any:tassel.way
    -> roost_find
+ { not asked_help && focus == "counts" } [get stuck, and take Tassel's help] # did: asked Tassel for help
    ~ asked_help = true
    >> any:tassel.attention
    >> any:tassel.strategy.still-out # needs: home < 10
    -> roost_find

= home_again
{ not example_done:
    -> roost_first_home
}
-> roost_turns

=== roost_reopen ===
// Reached from anywhere in the roost when the game is closed and opened again; walked once here.
* [some Gearlings are still out]
    >> rafi.welcome-back.01 # needs: home < 10 # ok: not-back the game was closed and opened again, so the child has been at the roost before
    -> END
* [all ten are home]
    ~ home = 10
    >> rafi.welcome-back.02 # needs: home == 10 # ok: not-back the game was closed and opened again, so the child has been at the roost before
    -> END

=== roost_first_home ===
~ example_done = true
>> rafi.example.start.01
>> rafi.count.01
>> rafi.example.last.01
{ grass == "coming":
    // four came: Rafi counted two of them up (five home), the gust comes, and the other two are the child's
    -> roost_gust
}
-> landed

= handover
>> any:rafi.handover
+ [tap the board's number, then each one waiting] # did: counted on from the board
    >> sky.count.01
    -> landed
+ { focus != "replies" && not miss_done } [start again from one] # did: started again from one
    ~ miss_done = true
    >> sky.count.01
    >> any:rafi.bump-hidden # needs: cover
    + + [count again, from the board's number] # did: counted on from the board
        >> sky.count.01
        >> any:rafi.fixed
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

=== roost_gust ===
~ cover = true
>> rafi.gust.01
{ grass == "coming":
    -> roost_first_home.handover
}
-> roost_find

=== roost_turns ===
+ [tap the board's number, then each one waiting] # did: counted on from the board
    >> sky.count.01
    -> roost_first_home.landed
+ { focus != "replies" && not miss_done && not cover } [start again from one] # did: started again from one
    ~ miss_done = true
    >> sky.count.01
    >> any:rafi.bump
    -> try_again
+ { focus != "replies" && not miss_done && cover } [start again from one, with the top row under the cover] # did: started again from one
    ~ miss_done = true
    >> sky.count.01
    >> any:rafi.bump-hidden # needs: cover
    -> try_again
+ { focus != "replies" && not miss_done } [count one of them twice] # did: counted one twice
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
    -> roost_first_home.landed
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
        -> roost_first_home.landed

=== roost_ten ===
>> rafi.reveal.01 # did: found every one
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
>> rafi.jolt.groan.01
>> rafi.jolt.fence.01
>> rafi.jolt.ask.01
-> roost_check

=== roost_check ===
+ [ring the bell for how many will be home] # did: rang the right bell
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.exact
    -> roost_last_two
+ { focus == "counts" } [ring a bell that is too small] # did: rang too small a number
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.waiting
    >> any:rafi.told.try-again
    -> again
+ { focus == "counts" } [ring a bell that is too big] # did: rang too big a number
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.hollow
    -> roost_last_two
+ { focus == "counts" } [ring the bell for the number already home] # did: rang the number already home
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.nothing
    >> any:rafi.told.try-again
    -> again

= again
+ [ring the bell for how many will be home] # did: rang the right bell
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
    + + [ring the bell for how many will be home] # did: rang the right bell
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_last_two
+ [ask Tassel for help, one step after another] # did: asked Tassel for help
    >> any:tassel.strategy.how-many-under
    >> any:tassel.strategy.first-new
    >> any:tassel.steps.one-new
    + + [ring the bell for how many will be home] # did: rang the right bell
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_last_two

=== roost_last_two ===
>> rafi.last-two.call.01
>> rafi.last-two.ask.01
+ [ring the bell for ten] # did: rang the right bell
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.exact
    -> roost_thanks
+ { focus == "counts" } [ring the bell for nine] # did: rang too small a number
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.waiting
    + + [ring the bell for ten] # did: rang the right bell
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_thanks
+ { focus == "counts" } [ring the bell for eight again] # did: rang the number already home
    >> sky.think.01
    >> sky.tell.01
    >> any:rafi.told.nothing
    + + [ring the bell for ten] # did: rang the right bell
        >> sky.think.01
        >> sky.tell.01
        >> any:rafi.told.exact
        -> roost_thanks

=== roost_thanks ===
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
