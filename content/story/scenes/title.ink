// The title screen and the look pick. A scene file: lines that start with >> name a spoken line by its id.
-> title_start

=== title_start ===
* [tap the start button] # did: tapped the start button # did: started the game
    >> ui.start.01
    -> title_look

=== title_look ===
>> ui.look.01
* [tap one of the four Skywrights] # did: tapped a look
    >> any:child.hi
    * * [tap the same one again] # did: picked a look
        -> END
