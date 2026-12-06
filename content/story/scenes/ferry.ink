// Dawn on the sky-ferry.
VAR gale_reply = "none"
VAR horn_early = false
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
>> gale.greet.02
>> gale.job.01
>> gale.job.02
* [pull the horn straight away] # did: pulled the horn early
    ~ horn_early = true
    >> any:gale.horn.early
    -> ferry_gust
* [walk the deck to the bow] # did: walked the deck
    -> ferry_gust

=== ferry_gust ===
>> gale.gust.01
>> tassel.first.01 # enter: tassel
>> tassel.first.02
-> ferry_tassel_reply

=== ferry_tassel_reply ===
* [say "Are you okay?"]
    >> child.reply.tassel.okay
    >> tassel.answer.okay
* [say "What are you?"]
    >> child.reply.tassel.what
    >> tassel.answer.what
* [say "You bonked me!"]
    >> child.reply.tassel.bonk
    >> tassel.answer.bonk
* [say nothing]
-
-> ferry_names

=== ferry_names ===
>> tassel.name.ask.01
* [pick a name] # did: picked a name
-
>> tassel.name.say-back.01
>> gale.word.01
>> gale.word.02
>> tassel.name.own.01 # ok: intro-again it has only just been given the name
>> tassel.stay.01
-> ferry_threads

=== ferry_threads ===
>> gale.threads.01
>> tassel.threads.01
>> gale.threads.02
* [stay on deck as the cloud thins]
    -> ferry_islands
* [go into the cabin]
    -> ferry_town

=== ferry_islands ===
>> tassel.islands.01
>> tassel.islands.02
-> ferry_town

=== ferry_town ===
>> gale.town.01
{ gale_reply == "there-yet":
    >> gale.town.remember-there-yet # needs: gale_reply == 'there-yet'
}
{ gale_reply == "bed":
    >> gale.town.remember-bed # needs: gale_reply == 'bed'
}
{ gale_reply == "hungry":
    >> gale.town.remember-hungry # needs: gale_reply == 'hungry'
}
* [pull the horn] # did: pulled the horn
    >> gale.horn.01
    -> END
* [walk over to Gale instead]
    >> gale.town.hint.01
    * * [pull the horn] # did: pulled the horn
        >> gale.horn.01
        -> END
