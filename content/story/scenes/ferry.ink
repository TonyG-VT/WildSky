// Dawn on the sky-ferry.
VAR gale_reply = "none"
-> ferry_wake

=== ferry_wake ===
>> gale.greet.01
-> ferry_gale_reply

=== ferry_gale_reply ===
* [say "Are we there yet?"] # did: asked if they are there yet
    ~ gale_reply = "there-yet"
    >> child.reply.gale.there-yet
    >> gale.answer.there-yet
* [say "My bed kept moving."] # did: said their bed kept moving
    ~ gale_reply = "bed"
    >> child.reply.gale.bed
    >> gale.answer.bed
* [say "I'm hungry."] # did: said they are hungry
    ~ gale_reply = "hungry"
    >> child.reply.gale.hungry
    >> gale.answer.hungry
* [say nothing and walk on]
-
-> ferry_job

=== ferry_job ===
>> gale.job.01
>> gale.job.02
* [pull the horn on the way round the deck] # did: pulled the horn early
    >> any:gale.horn.early
    -> ferry_rail
* [look around the deck and the cabin] # did: walked the deck
    -> ferry_rail

=== ferry_rail ===
// The views open when the child stops at a rail. The gust waits until the child is at the bow rail.
* [look out from a rail] # did: looked out from a rail
    -> ferry_gust
* [go into the cabin]
    -> ferry_gust

=== ferry_gust ===
* [be at the bow rail once Gale has finished talking]
* [stay away from the bow for a long while]
    >> gale.bow.call.01
    * * [go up to the bow] # did: went to the bow
-
>> gale.gust.01
>> tassel.first.01 # enter: tassel
>> gale.check.01
>> tassel.first.02
-> ferry_tassel_reply

=== ferry_tassel_reply ===
* [say "Ow! Yes!"] # did: said it hurt
    >> child.reply.tassel.ow
    >> tassel.answer.ow
* [say "What are you?"] # did: asked what Tassel is
    >> child.reply.tassel.what
    >> tassel.answer.what
* [say "You're all glowy!"] # did: said Tassel is glowy
    >> child.reply.tassel.glowy
    >> tassel.answer.glowy
* [say nothing]
    >> tassel.first.03
-
-> ferry_names

=== ferry_names ===
>> gale.word.01
>> gale.word.02
>> tassel.name.ask.01
* [pick a name from the nine cards] # did: picked a name
* [the ride is replayed after the game was closed: the nine cards do not show again, only the one picked before] # did: picked a name
-
>> tassel.name.say-back.01
>> gale.word.03
>> tassel.name.own.01 # ok: intro-again it has only just been given the name
>> tassel.stay.01
* [stay on deck as the ferry clears the cloud bank]
    -> ferry_islands
* [go into the cabin]
    -> ferry_town

=== ferry_islands ===
>> tassel.islands.01
>> tassel.islands.02
>> tassel.islands.03
-> ferry_town

=== ferry_town ===
>> gale.town.01
>> gale.town.02
{ gale_reply == "there-yet":
    >> gale.town.remember-there-yet # needs: gale_reply == 'there-yet'
}
{ gale_reply == "bed":
    >> gale.town.remember-bed # needs: gale_reply == 'bed'
}
{ gale_reply == "hungry":
    >> gale.town.remember-hungry # needs: gale_reply == 'hungry'
}
>> gale.town.horn.01
* [pull the horn] # did: pulled the horn
    >> gale.horn.01
    -> END
* [walk over to Gale instead]
    >> gale.town.hint.01
    * * [pull the horn] # did: pulled the horn
        >> gale.horn.01
        -> END
