// Docking at Highwind Haven: off the ferry, the gap, the crates and the bank, Rafi, and Mara's call.
VAR rafi_reply = "none"
VAR nugget = "barrel"
VAR with_rafi = true
-> dock_land

=== dock_land ===
>> gale.dock.01 # did: came on the ferry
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
* [push the booming barrel over on the way] # did: pushed the barrel over # did: found Nugget in the barrel
    ~ nugget = "following"
* [leave the barrel booming]
-
* [climb the crates and slide down the bank] # did: climbed the crates
-
-> dock_rafi

=== dock_rafi ===
{ nugget == "following":
    >> rafi.dock.nugget.01 # enter: rafi # needs: nugget == 'following'
- else:
    >> rafi.dock.shoes.01 # enter: rafi
}
>> rafi.dock.blew.01
>> tassel.gearling.01
>> rafi.dock.who.01 # ok: intro-again he blurts out his trouble first, and says who he is when Tassel asks
>> rafi.dock.ask.01
>> tassel.skywright.01
>> rafi.dock.skywright.01
>> rafi.dock.ask.02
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
>> rafi.dock.come.01
* [go with Rafi]
    -> town_mara
* [wander off, and come under the windmill alone] # exit: rafi
    ~ with_rafi = false
    -> town_mara

=== town_mara ===
{ with_rafi:
    >> rafi.waving.01 # needs: with_rafi
}
>> mara.call.01 # enter: mara
{ with_rafi:
    >> rafi.mara.01 # needs: with_rafi
    >> mara.call.02 # needs: with_rafi
- else:
    >> mara.call.alone.01 # needs: with_rafi == false
}
-> END
