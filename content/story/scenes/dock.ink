// Docking at Highwind Haven: off the ferry, the gap, the crates and the bank, Rafi, and Mara's call.
VAR rafi_reply = "none"
-> dock_land

=== dock_land ===
>> gale.dock.01
>> gale.dock.02
* [go straight on along the dock]
    -> dock_moves
* [turn back to the ferry first]
    >> any:gale.dock.back
    -> dock_moves

=== dock_moves ===
* [jump the gap] # did: jumped the gap
* [miss the jump and fall] # did: fell
    >> any:tassel.fall
    * * [jump the gap] # did: jumped the gap
-
* [climb the crates and slide down the bank] # did: climbed the crates
-
-> dock_rafi

=== dock_rafi ===
>> rafi.dock.shoes.01 # enter: rafi
>> rafi.dock.blew.01
>> tassel.gearling.01
>> rafi.dock.who.01 # ok: intro-again he blurts out his trouble first, and says who he is when Tassel asks
-> dock_rafi_reply

=== dock_rafi_reply ===
* [say "I'll help you look!"] # did: said they would help look
    ~ rafi_reply = "help"
    >> child.reply.rafi.help
    >> rafi.answer.help
* [say "How many did you lose?"] # did: asked how many
    ~ rafi_reply = "many"
    >> child.reply.rafi.many
    >> rafi.answer.many
* [say "A blue dog?"] # did: asked about the blue dog
    ~ rafi_reply = "dog"
    >> child.reply.rafi.dog
    >> rafi.answer.dog
* [say nothing]
-
-> town_mara

=== town_mara ===
>> rafi.dock.come.01
* [the windmill jerks; Tassel has been quiet for a while]
    >> tassel.waving.01
    >> rafi.waving.01
* [the windmill jerks; Tassel spoke a moment ago]
-
>> mara.call.01 # enter: mara
>> rafi.mara.01
>> mara.call.02
-> END
