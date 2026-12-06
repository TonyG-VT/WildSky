// The title screen and the look pick. A scene file: lines that start with >> name a spoken line by its id.
-> title_start

=== title_start ===
* [tap the start button] # did: tapped the start button
    >> ui.start.01
    * * [tap it again] # did: started the game
        -> title_look

=== title_look ===
* [tap one of the four children] # did: tapped a look
    >> any:child.hi
    * * [tap the same one again] # did: picked a look
        -> END
